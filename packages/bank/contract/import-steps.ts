import type { BankKind } from '@repo/bank/contract/bank';
import { technologyIdOf } from '@repo/bank/contract/bank';
import type { ImportCertification, ImportEducation, ImportRole } from '@repo/bank/contract/import';
import { addsRole, roleKey } from '@repo/bank/contract/import-plan';
import type { ImportPreview, ProjectPreview, Ticks } from '@repo/bank/contract/import-plan';

/*
 * The commands of an import: the steps that an Add runs for the ticked items
 * of a preview, in the order of the block, and the run of them through the
 * bank's own commands. See `import-plan.ts` for the preview and its ticks.
 */

/** The plain fields of a role's command, as the bank stores them. */
type RoleInput = Omit<ImportRole, 'private'>;
type ProjectInput = Omit<ProjectPreview['value'], 'private'> & {
  readonly roleId: string;
};
type EducationInput = Omit<ImportEducation, 'private'>;
type CertificationInput = Omit<ImportCertification, 'private'>;

/**
 * One command of an Add, in order. `id` is the record's ID, and `parent` the
 * key of the step whose record it needs. `private` asks for a "Private" mark
 * after the add, since an add writes a public record. `label` names the item
 * in the report.
 */
export type ImportStep = {
  readonly key: string;
  readonly id: string;
  readonly label: string;
} & (
  | {
      readonly kind: 'role';
      readonly input: RoleInput & { readonly id: string };
      readonly private: boolean;
    }
  | {
      readonly kind: 'project';
      readonly parent: string | undefined;
      readonly input: ProjectInput & { readonly id: string };
      readonly private: boolean;
    }
  | {
      readonly kind: 'fact';
      readonly parent: string;
      readonly input: {
        readonly id: string;
        readonly projectId: string;
        readonly text: string;
      };
      readonly private: boolean;
    }
  | {
      readonly kind: 'technology';
      readonly parent: string;
      readonly input: {
        readonly projectId: string;
        readonly key: string;
        readonly name: string;
      };
    }
  | {
      readonly kind: 'education';
      readonly input: EducationInput & { readonly id: string };
      readonly private: boolean;
    }
  | {
      readonly kind: 'certification';
      readonly input: CertificationInput & { readonly id: string };
      readonly private: boolean;
    }
);

export type ImportKind = ImportStep['kind'];

/** Splits the "Private" mark from the fields that a command takes. */
function split<T extends { readonly private: boolean }>(value: T): [Omit<T, 'private'>, boolean] {
  const { private: mark, ...fields } = value;
  return [fields, mark];
}

/**
 * The commands of an Add, for the ticked items, in the order of the block:
 * the role, each project with its facts and then its technologies, each
 * school and each certification.
 *
 * A parent orders its records by the time they were added, then by ID, and
 * the server can stamp one time on every record of one Add. So the first
 * record takes `base`, an ID that the object pool made, and each later one
 * takes `base` and its number, such as `<base>-007`: the IDs sort in the
 * order of the block, and the facts and the projects keep it.
 */
export function importSteps(
  preview: ImportPreview,
  ticks: Ticks,
  base: string,
): ReadonlyArray<ImportStep> {
  const ticked = <T extends { readonly key: string }>(items: ReadonlyArray<T>) =>
    items.filter((item) => ticks.has(item.key));
  const role = preview.role && addsRole(preview) && ticks.has(roleKey) ? preview.role : null;
  const projects = ticked(preview.projects);
  const education = ticked(preview.education);
  const certifications = ticked(preview.certifications);
  const count =
    (role ? 1 : 0) +
    projects.reduce((sum, project) => sum + 1 + ticked(project.facts).length, 0) +
    education.length +
    certifications.length;
  const width = Math.max(3, String(count).length);
  let next = 0;
  const take = () => {
    const id = next === 0 ? base : `${base}-${String(next).padStart(width, '0')}`;
    next += 1;
    return id;
  };
  const steps: Array<ImportStep> = [];
  let roleId = preview.home?.id ?? '';
  if (role) {
    const [fields, mark] = split(role.value);
    const id = take();
    roleId = id;
    steps.push({
      kind: 'role',
      key: roleKey,
      id,
      label: fields.employer,
      input: { id, ...fields },
      private: mark,
    });
  }
  for (const project of projects) {
    const [fields, mark] = split(project.value);
    const id = take();
    steps.push({
      kind: 'project',
      key: project.key,
      id,
      label: fields.name,
      parent: role ? roleKey : undefined,
      input: { id, roleId, ...fields },
      private: mark,
    });
    for (const fact of ticked(project.facts)) {
      const factId = take();
      steps.push({
        kind: 'fact',
        key: fact.key,
        id: factId,
        label: fact.value.text,
        parent: project.key,
        input: { id: factId, projectId: id, text: fact.value.text },
        private: fact.value.private,
      });
    }
    for (const technology of ticked(project.technologies)) {
      steps.push({
        kind: 'technology',
        key: technology.key,
        id: technologyIdOf(id, technology.value.key),
        label: technology.value.name,
        parent: project.key,
        input: { projectId: id, ...technology.value },
      });
    }
  }
  for (const school of education) {
    const [fields, mark] = split(school.value);
    const id = take();
    steps.push({
      kind: 'education',
      key: school.key,
      id,
      label: fields.school,
      input: { id, ...fields },
      private: mark,
    });
  }
  for (const certification of certifications) {
    const [fields, mark] = split(certification.value);
    const id = take();
    steps.push({
      kind: 'certification',
      key: certification.key,
      id,
      label: fields.name,
      input: { id, ...fields },
      private: mark,
    });
  }
  return steps;
}

/** An input with its ID left open, so the object pool makes it. */
type OpenId<I> = Omit<I, 'id'> & { readonly id?: string };

/** The input of a step's command. */
type InputOf<K extends ImportKind> = Extract<ImportStep, { kind: K }>['input'];

/** What a command that adds a record gives: its input with the ID, or undefined when refused. */
type Added = { readonly id: string } | undefined;

/**
 * The commands that an Add runs, as the screen's stamped commands. Each one
 * gives undefined when the object pool refused its input.
 */
export type ImportWriters = {
  readonly [K in Exclude<ImportKind, 'technology'>]: (input: OpenId<InputOf<K>>) => Added;
} & {
  readonly technology: (input: InputOf<'technology'>) => unknown;
  readonly markPrivate: (mark: {
    readonly record: BankKind;
    readonly id: string;
    readonly private: true;
  }) => unknown;
};

/** Runs the command of one step. `open` leaves its ID to the object pool. */
function runStep(step: ImportStep, write: ImportWriters, open = false): unknown {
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

/** The ID of what a command added, or undefined when it refused. */
function addedId(result: unknown): string | undefined {
  return typeof result === 'object' &&
    result !== null &&
    'id' in result &&
    typeof result.id === 'string'
    ? result.id
    : undefined;
}

/** An Add that ran: its steps, and the keys of the steps that did not run. */
export type ImportRun = {
  readonly steps: ReadonlyArray<ImportStep>;
  readonly failed: ReadonlySet<string>;
};

/**
 * Runs an Add of the ticked items in order. The first add goes without an
 * ID, so the object pool makes it, and each later ID derives from it (see
 * `importSteps`). A step under a parent that did not run does not run
 * either. A private item gets its mark right after its add.
 */
export function runImport(preview: ImportPreview, ticks: Ticks, write: ImportWriters): ImportRun {
  const [first] = importSteps(preview, ticks, '');
  if (!first) {
    return { steps: [], failed: new Set() };
  }
  const base = addedId(runStep(first, write, true));
  const steps = importSteps(preview, ticks, base ?? '');
  if (base === undefined) {
    return { steps, failed: new Set(steps.map((step) => step.key)) };
  }
  const failed = new Set<string>();
  for (const [index, step] of steps.entries()) {
    const parent = 'parent' in step ? step.parent : undefined;
    if (parent !== undefined && failed.has(parent)) {
      failed.add(step.key);
    } else if (index > 0 && runStep(step, write) === undefined) {
      failed.add(step.key);
    } else if ('private' in step && step.private) {
      write.markPrivate({ record: step.kind, id: step.id, private: true });
    }
  }
  return { steps, failed };
}

const nouns: Record<ImportKind, readonly [string, string]> = {
  role: ['role', 'roles'],
  project: ['project', 'projects'],
  fact: ['fact', 'facts'],
  technology: ['technology', 'technologies'],
  education: ['school', 'schools'],
  certification: ['certification', 'certifications'],
};

const kinds: ReadonlyArray<ImportKind> = [
  'role',
  'project',
  'fact',
  'technology',
  'education',
  'certification',
];

/** How many of each kind, such as "1 role, 3 projects, 14 facts", or '' for none. */
export function countsLabel(steps: ReadonlyArray<{ readonly kind: ImportKind }>): string {
  return kinds
    .map((kind) => {
      const count = steps.filter((step) => step.kind === kind).length;
      const [one, many] = nouns[kind];
      return count === 0 ? '' : `${count} ${count === 1 ? one : many}`;
    })
    .filter(Boolean)
    .join(', ');
}
