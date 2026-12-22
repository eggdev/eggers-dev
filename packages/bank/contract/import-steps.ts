import * as Bank from '@repo/bank/contract/bank';
import type { ImportCertification, ImportEducation, ImportRole } from '@repo/bank/contract/import';
import * as ImportPlan from '@repo/bank/contract/import-plan';
import type { ImportPreview, ProjectPreview, Ticks } from '@repo/bank/contract/import-plan';

/*
 * The commands of an import: the steps that an Add runs for the ticked items
 * of a preview, in the order of the block, and the run of them through the
 * bank's own commands. See `import-plan.ts` for the preview and its ticks.
 */

/** The fields of a role's command, as the bank stores them, with its "Private" mark. */
type RoleInput = ImportRole;
type ProjectInput = ProjectPreview['value'] & { readonly roleId: string };
type EducationInput = ImportEducation;
type CertificationInput = ImportCertification;

/**
 * One command of an Add, in order. `id` is the record's ID, and `parent` the
 * key of the step whose record it needs. The input carries `private`, so a
 * private item is written "Private" in the transaction that adds it, and no
 * public read ever sees it. `label` names the item in the report.
 */
export type ImportStep = {
  readonly key: string;
  readonly id: string;
  readonly label: string;
} & (
  | {
      readonly kind: 'role';
      readonly input: RoleInput & { readonly id: string };
    }
  | {
      readonly kind: 'project';
      readonly parent: string | undefined;
      readonly input: ProjectInput & { readonly id: string };
    }
  | {
      readonly kind: 'fact';
      readonly parent: string;
      readonly input: {
        readonly id: string;
        readonly projectId: string;
        readonly text: string;
        readonly private: boolean;
      };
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
    }
  | {
      readonly kind: 'certification';
      readonly input: CertificationInput & { readonly id: string };
    }
);

export type ImportKind = ImportStep['kind'];

/**
 * The commands of an Add, for the ticked items, in the order of the block:
 * the role, each project with its facts and then its technologies, each
 * school and each certification.
 *
 * A parent orders its records by the time they were added, then by ID, and
 * the server can stamp one time on every record of one Add. So the first
 * record takes `base`, an ID the writer made, and each later one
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
  const role =
    preview.role && ImportPlan.addsRole(preview) && ticks.has(ImportPlan.roleKey)
      ? preview.role
      : null;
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
  const steps: ImportStep[] = [];
  let roleId = preview.home?.id ?? '';
  if (role) {
    const fields = role.value;
    const id = take();
    roleId = id;
    steps.push({
      kind: 'role',
      key: ImportPlan.roleKey,
      id,
      label: fields.employer,
      input: { id, ...fields },
    });
  }
  for (const project of projects) {
    const fields = project.value;
    const id = take();
    steps.push({
      kind: 'project',
      key: project.key,
      id,
      label: fields.name,
      parent: role ? ImportPlan.roleKey : undefined,
      input: { id, roleId, ...fields },
    });
    for (const fact of ticked(project.facts)) {
      const factId = take();
      steps.push({
        kind: 'fact',
        key: fact.key,
        id: factId,
        label: fact.value.text,
        parent: project.key,
        input: {
          id: factId,
          projectId: id,
          text: fact.value.text,
          private: fact.value.private,
        },
      });
    }
    for (const technology of ticked(project.technologies)) {
      steps.push({
        kind: 'technology',
        key: technology.key,
        id: Bank.technologyIdOf(id, technology.value.key),
        label: technology.value.name,
        parent: project.key,
        input: { projectId: id, ...technology.value },
      });
    }
  }
  for (const school of education) {
    const fields = school.value;
    const id = take();
    steps.push({
      kind: 'education',
      key: school.key,
      id,
      label: fields.school,
      input: { id, ...fields },
    });
  }
  for (const certification of certifications) {
    const fields = certification.value;
    const id = take();
    steps.push({
      kind: 'certification',
      key: certification.key,
      id,
      label: fields.name,
      input: { id, ...fields },
    });
  }
  return steps;
}

const nouns: globalThis.Record<ImportKind, readonly [string, string]> = {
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
