import type { ImportPreview, Ticks } from '@repo/bank/contract/import-plan';
import * as ImportSteps from '@repo/bank/contract/import-steps';
import type { ImportKind, ImportStep } from '@repo/bank/contract/import-steps';

/*
 * The run of an import: the steps of `import-steps.ts`, through the bank's
 * own commands as the owner, and what became of each one. A step is one
 * transaction: a private item is added "Private" in it. The bank is the
 * record of the run: a step whose record is in the bank is done, so a retry
 * runs only what is missing, with the same IDs and the same parents, and
 * adds nothing twice.
 */

/** An input with its ID left open, so the writer makes it. */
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
};

/** What the bank holds now of a step's record: nothing, or the record, with its status for a technology. */
export type Held = { readonly id: string; readonly status?: string } | undefined;

/** Reads the bank for the record of a step. */
export type HeldOf = (step: ImportStep) => Held;

/** The steps of an Add from the ID of its first record: `importSteps` with its preview and ticks. */
export type ImportPlan = (base: string) => ReadonlyArray<ImportStep>;

/** A run of an import: its steps, the transactions of each step, and the steps that did not run. */
export type ImportRun = {
  readonly steps: ReadonlyArray<ImportStep>;
  /** The transactions that each step sent, by the key of the step. */
  readonly sent: ReadonlyMap<string, ReadonlyArray<string>>;
  readonly failed: ReadonlySet<string>;
  /** The plan that gave the steps, so a retry can give them a new base. */
  readonly plan: ImportPlan;
  /** The first record’s ID, or undefined when the pool refused the first add. */
  readonly base: string | undefined;
};

/** Leaves the first record's ID for the writer to make. */
function inputWithId<I extends { readonly id: string }>(
  { id, ...input }: I,
  open: boolean,
): OpenId<I> {
  return open ? input : { ...input, id };
}

/** Runs the command of one step. `open` leaves its ID to the writer. */
function runStep(step: ImportStep, write: ImportWriters, open = false): Ran {
  if (step.kind === 'role') {
    return write.role(inputWithId(step.input, open));
  }
  if (step.kind === 'project') {
    return write.project(inputWithId(step.input, open));
  }
  if (step.kind === 'fact') {
    return write.fact(inputWithId(step.input, open));
  }
  if (step.kind === 'technology') {
    return write.technology(step.input);
  }
  if (step.kind === 'education') {
    return write.education(inputWithId(step.input, open));
  }
  return write.certification(inputWithId(step.input, open));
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

/** Whether the bank holds a step's record: there, and confirmed when it is a technology. */
export function isDone(step: ImportStep, held: Held): boolean {
  if (!held) {
    return false;
  }
  return step.kind !== 'technology' || held.status === 'confirmed';
}

/**
 * Runs the steps in order from `from`, skipping each step that the bank
 * holds already. A step under a parent that did not go in does not run.
 */
function runSteps(
  steps: ReadonlyArray<ImportStep>,
  write: ImportWriters,
  heldOf: HeldOf | undefined,
  sent: Map<string, string[]>,
  failed: Set<string>,
  from = 0,
): void {
  for (const step of steps.slice(from)) {
    const parent = 'parent' in step ? step.parent : undefined;
    if (parent !== undefined && failed.has(parent)) {
      failed.add(step.key);
    } else if (!isDone(step, heldOf?.(step))) {
      const ran = runStep(step, write);
      sent.set(step.key, [...(sent.get(step.key) ?? []), ran.transactionId]);
      if (ran.input === undefined) {
        failed.add(step.key);
      }
    }
  }
}

/**
 * Starts a run of a plan. The first add goes without an ID, so the
 * writer makes it, and each later ID derives from it (see `importSteps`). When
 * the pool refuses the first add, nothing else runs, and the run has no
 * base: its steps hold no ID that a retry may send.
 */
function startRun(plan: ImportPlan, write: ImportWriters): ImportRun {
  const [first] = plan('');
  if (!first) {
    return { steps: [], sent: new Map(), failed: new Set(), plan, base: undefined };
  }
  const ran = runStep(first, write, true);
  const base = addedId(ran.input);
  const steps = plan(base ?? '');
  const sent = new Map<string, string[]>([[first.key, [ran.transactionId]]]);
  if (base === undefined) {
    return { steps, sent, failed: new Set(steps.map((step) => step.key)), plan, base };
  }
  const failed = new Set<string>();
  runSteps(steps, write, undefined, sent, failed, 1);
  return { steps, sent, failed, plan, base };
}

/** Runs an Add of the ticked items of a preview. */
export function runImport(preview: ImportPreview, ticks: Ticks, write: ImportWriters): ImportRun {
  return startRun((base) => ImportSteps.importSteps(preview, ticks, base), write);
}

/**
 * Runs an earlier Add again. When its first add went in, each step keeps
 * its ID and parent, and a step whose record the bank holds counts as done,
 * so nothing goes in twice. The transactions add to those of the run. When
 * the pool refused the first add, no ID was made, so the run starts over
 * with a new ID: a retry never sends an empty ID or parent.
 */
export function retryImport(run: ImportRun, write: ImportWriters, heldOf: HeldOf): ImportRun {
  if (run.base === undefined) {
    return startRun(run.plan, write);
  }
  const sent = new Map<string, string[]>([...run.sent].map(([key, ids]) => [key, [...ids]]));
  const failed = new Set<string>();
  runSteps(run.steps, write, heldOf, sent, failed);
  return { ...run, sent, failed };
}

/** What became of a step: in the bank, still on its way to the server, or not in the bank. */
export type StepState = 'added' | 'sending' | 'missing';

/**
 * The state of each step of a run, by its key. A step with a transaction
 * that the server has not answered is sending. Once the server answered,
 * the bank decides: a record that is there is added, and one that the
 * server refused has left it.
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
