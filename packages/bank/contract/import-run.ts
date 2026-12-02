import type { BankKind } from '@repo/bank/contract/bank';
import type { ImportPreview, Ticks } from '@repo/bank/contract/import-plan';
import { importSteps } from '@repo/bank/contract/import-steps';
import type { ImportKind, ImportStep } from '@repo/bank/contract/import-steps';

/*
 * The run of an import: the steps of `import-steps.ts`, through the bank's
 * own commands as the owner, and what became of each one. A step is one
 * transaction, or two for a private item: its add, then its "Private" mark.
 * The bank is the record of the run: a step whose record is in the bank,
 * with its mark, is done, so a retry runs only what is missing, with the
 * same IDs and the same parents, and adds nothing twice.
 */

/** An input with its ID left open, so the object pool makes it. */
type OpenId<I> = Omit<I, 'id'> & { readonly id?: string };

/** The input of a step's command. */
type InputOf<K extends ImportKind> = Extract<ImportStep, { kind: K }>['input'];

/**
 * What a run of one command gives: the ID of its transaction, and its input
 * with each stamp filled in, or undefined when the object pool refused it.
 */
export type Ran = { readonly transactionId: string; readonly input: unknown };

/** The commands that an import runs, as the screen's stamped runs. */
export type ImportWriters = {
  readonly [K in ImportKind]: (input: OpenId<InputOf<K>>) => Ran;
} & {
  readonly markPrivate: (mark: {
    readonly record: BankKind;
    readonly id: string;
    readonly private: true;
  }) => string;
};

/**
 * What the bank holds of a step's record now: nothing, or the record with
 * its "Private" mark and, for a technology, its status.
 */
export type Held = { readonly private?: boolean; readonly status?: string } | undefined;

/** Reads the bank for the record of a step. */
export type HeldOf = (step: ImportStep) => Held;

/** A run of an import: its steps, the transactions of each step, and the steps that did not run. */
export type ImportRun = {
  readonly steps: ReadonlyArray<ImportStep>;
  /** The transactions that each step sent, by the key of the step. */
  readonly sent: ReadonlyMap<string, ReadonlyArray<string>>;
  readonly failed: ReadonlySet<string>;
};

/** Runs the command of one step. `open` leaves its ID to the object pool. */
function runStep(step: ImportStep, write: ImportWriters, open = false): Ran {
  const id = open ? undefined : step.id;
  switch (step.kind) {
    case 'role': {
      return write.role({ ...step.input, id });
    }
    case 'project': {
      return write.project({ ...step.input, id });
    }
    case 'fact': {
      return write.fact({ ...step.input, id });
    }
    case 'technology': {
      return write.technology(step.input);
    }
    case 'education': {
      return write.education({ ...step.input, id });
    }
    case 'certification': {
      return write.certification({ ...step.input, id });
    }
  }
}

/** The ID in what a command gave, or undefined when it refused. */
function addedId(input: unknown): string | undefined {
  return typeof input === 'object' &&
    input !== null &&
    'id' in input &&
    typeof input.id === 'string'
    ? input.id
    : undefined;
}

/** Whether a step wants the "Private" mark after its add. */
const wantsMark = (step: ImportStep): boolean => 'private' in step && step.private;

/**
 * Whether the bank holds a step's record as the step asks: there, with its
 * "Private" mark when it is private, and confirmed when it is a technology.
 */
export function isDone(step: ImportStep, held: Held): boolean {
  if (!held) {
    return false;
  }
  if (step.kind === 'technology') {
    return held.status === 'confirmed';
  }
  return !wantsMark(step) || held.private === true;
}

/**
 * Runs the steps in order from `from`, skipping each step that the bank
 * holds already. A step under a parent that did not go in does not run. A
 * private item gets its mark right after its add, and an item that is in
 * the bank without its mark gets only the mark.
 */
function runSteps(
  steps: ReadonlyArray<ImportStep>,
  write: ImportWriters,
  heldOf: HeldOf | undefined,
  sent: Map<string, Array<string>>,
  failed: Set<string>,
  from = 0,
): void {
  const send = (key: string, transactionId: string) =>
    sent.set(key, [...(sent.get(key) ?? []), transactionId]);
  for (const step of steps.slice(from)) {
    const parent = 'parent' in step ? step.parent : undefined;
    const held = heldOf?.(step);
    if (parent !== undefined && failed.has(parent)) {
      failed.add(step.key);
    } else if (isDone(step, held)) {
      continue;
    } else if (held && step.kind !== 'technology') {
      send(step.key, write.markPrivate({ record: step.kind, id: step.id, private: true }));
    } else {
      const ran = runStep(step, write);
      send(step.key, ran.transactionId);
      if (ran.input === undefined) {
        failed.add(step.key);
      } else if (wantsMark(step) && step.kind !== 'technology') {
        send(step.key, write.markPrivate({ record: step.kind, id: step.id, private: true }));
      }
    }
  }
}

/**
 * Runs an Add of the ticked items. The first add goes without an ID, so the
 * object pool makes it, and each later ID derives from it (see
 * `importSteps`). When the pool refuses the first add, nothing else runs.
 */
export function runImport(preview: ImportPreview, ticks: Ticks, write: ImportWriters): ImportRun {
  const [first] = importSteps(preview, ticks, '');
  if (!first) {
    return { steps: [], sent: new Map(), failed: new Set() };
  }
  const ran = runStep(first, write, true);
  const base = addedId(ran.input);
  const steps = importSteps(preview, ticks, base ?? '');
  const sent = new Map<string, Array<string>>([[first.key, [ran.transactionId]]]);
  if (base === undefined) {
    return { steps, sent, failed: new Set(steps.map((step) => step.key)) };
  }
  const [head] = steps;
  if (head && wantsMark(head) && head.kind !== 'technology') {
    sent.set(head.key, [
      ran.transactionId,
      write.markPrivate({ record: head.kind, id: head.id, private: true }),
    ]);
  }
  const failed = new Set<string>();
  runSteps(steps, write, undefined, sent, failed, 1);
  return { steps, sent, failed };
}

/**
 * Runs the steps of an earlier Add again, with their IDs and parents. A step
 * whose record the bank holds, with its mark, counts as done and does not
 * run, so nothing goes in twice.
 */
export function retryImport(
  steps: ReadonlyArray<ImportStep>,
  write: ImportWriters,
  heldOf: HeldOf,
): ImportRun {
  const sent = new Map<string, Array<string>>();
  const failed = new Set<string>();
  runSteps(steps, write, heldOf, sent, failed);
  return { steps, sent, failed };
}

/** What became of a step: in the bank, still on its way to the server, or not in the bank. */
export type StepState = 'added' | 'sending' | 'missing';

/**
 * The state of each step of a run, by its key. A step with a transaction
 * that the server has not answered is sending. Once the server answered,
 * the bank decides: a record that is there, with its mark, is added. A
 * record that the server refused leaves the bank, and a private one whose
 * mark the server refused is not added either.
 */
export function stepStates(
  run: Pick<ImportRun, 'steps' | 'sent'>,
  heldOf: HeldOf,
  pending: ReadonlySet<string>,
): ReadonlyMap<string, StepState> {
  return new Map(
    run.steps.map((step) => {
      if ((run.sent.get(step.key) ?? []).some((id) => pending.has(id))) {
        return [step.key, 'sending'];
      }
      return [step.key, isDone(step, heldOf(step)) ? 'added' : 'missing'];
    }),
  );
}
