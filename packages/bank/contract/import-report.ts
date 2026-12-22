import type { Role } from '@repo/bank/contract/bank';
import type { Checked } from '@repo/bank/contract/import';
import * as ImportPlan from '@repo/bank/contract/import-plan';
import type { ImportPreview, ProjectPreview, Ticks } from '@repo/bank/contract/import-plan';
import type { ImportKind, ImportStep } from '@repo/bank/contract/import-steps';
import * as RoleKind from '@repo/bank/contract/role-kind';
import * as Tree from '@repo/bank/contract/tree';

/*
 * The machine import: an agent on the owner's machine sends a bank-import
 * block, and the server runs the import screen's plan on it with the
 * screen's default ticks. This module holds the report of each item:
 * added, or the reason it stayed out, in the preview's words. The route is
 * `import-route.ts`, apart, so the studio's contract stays small.
 * See docs/contributing/architecture/owner-imports-work.md#the-machine-import.
 */

/** A role of the bank, as the caller picks a `roleId` from it. */
export type ImportRoleSummary = {
  readonly id: string;
  readonly kind: RoleKind.RoleKind;
  readonly employer: string;
  readonly title: string;
  readonly start: string;
  readonly end: string;
};

/** Every role of the bank, newest first, as the studio lists them. */
export function roleSummaries(roles: ReadonlyArray<Role>): ReadonlyArray<ImportRoleSummary> {
  return roles.toSorted(Tree.newestFirst).map((role) => ({
    id: role.id,
    kind: RoleKind.roleKindOf(role),
    employer: role.employer,
    title: role.title,
    start: role.start,
    end: role.end,
  }));
}

/** The kind of an item in the report: a school is `education` in the steps. */
export const reportItemKinds = [
  'role',
  'project',
  'fact',
  'technology',
  'school',
  'certification',
] as const;
export type ReportKind = (typeof reportItemKinds)[number];

const reportKinds: globalThis.Record<ImportKind, ReportKind> = {
  role: 'role',
  project: 'project',
  fact: 'fact',
  technology: 'technology',
  education: 'school',
  certification: 'certification',
};

/**
 * One item of the block. `added` after a write, `wouldAdd` on a dry run.
 * `id` is the record that the write made. `reason` says why an item stayed
 * out. `project` names the project of a fact or a technology.
 */
export type ReportItem = {
  readonly kind: ReportKind;
  readonly label: string;
  readonly project?: string;
  readonly id?: string;
  readonly reason?: string;
} & ({ readonly added: boolean } | { readonly wouldAdd: boolean });

/** The response of a dry run or completed machine import. */
export type BankImportBody = {
  readonly dryRun: boolean;
  readonly roles: ReadonlyArray<ImportRoleSummary>;
  readonly problem?: string;
  readonly home: { readonly id: string; readonly employer: string } | null;
  readonly ignored: ReadonlyArray<string>;
  readonly items: ReadonlyArray<ReportItem>;
};

/** Why a project's part stays out while its project does. */
export const projectLeftOut = 'Its project is not added.';

/** Why a project of a name that its role holds stays out. */
export const projectExists = 'A project with this name exists.';

/** Why a school or a certification that the bank holds stays out. */
export const alreadyHeld = 'Already in your bank.';

const problemsOf = (item: Checked<unknown>) =>
  item.problems.length > 0 ? item.problems.join(' ') : undefined;

/** Why the block's role adds no role: a problem, no single match, or the role it matched. */
function roleReason(role: NonNullable<ImportPreview['role']>): string | undefined {
  if (role.ambiguous.length > 0) {
    return ImportPlan.pickARole;
  }
  if (role.match) {
    const where =
      RoleKind.roleKindOf(role.match) === 'side'
        ? `Adds to your existing side project ${role.match.employer.trim()}`
        : `Adds to your existing role at ${role.match.employer.trim()}`;
    return `${where} (${role.match.id}).`;
  }
  return undefined;
}

/** Why a project stays out with the default ticks. */
function projectReason(project: ProjectPreview): string {
  return problemsOf(project) ?? project.blocked ?? (project.exists ? projectExists : 'Not ticked.');
}

/** Why a fact stays out: a problem, its project, its question, or a fact that says the same. */
function factReason(fact: ProjectPreview['facts'][number], projectTicked: boolean): string {
  const problem = problemsOf(fact);
  if (problem) {
    return problem;
  }
  if (!projectTicked) {
    return projectLeftOut;
  }
  if (fact.value.tier === 'bank+question') {
    return `Waits for your answer. Question: ${fact.value.question.trim() || 'Check this fact before you add it.'}`;
  }
  if (fact.same) {
    return `${fact.same.inBank ? 'Already in your bank' : 'Also earlier in this block'}: “${fact.same.text.trim()}” (${fact.same.project.trim() || 'Project'})`;
  }
  return 'Not ticked.';
}

/**
 * The report of a preview with its ticks: each item of the block in its
 * order, the role, each project with its facts and then its technologies,
 * each school and each certification. A ticked item is added, with the ID
 * of its step; any other says why it stays out.
 */
export function reportOf(
  preview: ImportPreview,
  ticks: Ticks,
  steps: ReadonlyArray<ImportStep>,
  dryRun: boolean,
): ReadonlyArray<ReportItem> {
  const ids = new Map(steps.map((step) => [step.key, step.id]));
  const item = (
    key: string,
    kind: ImportKind,
    label: string,
    reason: () => string,
    project?: string,
  ): ReportItem => {
    const ticked = ticks.has(key);
    const id = ticked && !dryRun ? ids.get(key) : undefined;
    return {
      kind: reportKinds[kind],
      label,
      ...(project === undefined ? {} : { project }),
      ...(dryRun ? { wouldAdd: ticked } : { added: ticked }),
      ...(id === undefined ? {} : { id }),
      ...(ticked ? {} : { reason: reason() }),
    };
  };
  const { role } = preview;
  const roleItems = role
    ? [
        item(
          ImportPlan.roleKey,
          'role',
          role.value.employer,
          () => problemsOf(role) ?? roleReason(role) ?? 'Not ticked.',
        ),
      ]
    : [];
  const projects = preview.projects.flatMap((project) => {
    const projectTicked = ticks.has(project.key);
    const { name } = project.value;
    return [
      item(project.key, 'project', name, () => projectReason(project)),
      ...project.facts.map((fact) =>
        item(fact.key, 'fact', fact.value.text, () => factReason(fact, projectTicked), name),
      ),
      ...project.technologies.map((technology) =>
        item(
          technology.key,
          'technology',
          technology.value.name,
          () => problemsOf(technology) ?? (projectTicked ? 'Not ticked.' : projectLeftOut),
          name,
        ),
      ),
    ];
  });
  const credentials = [
    ...preview.education.map((school) =>
      item(school.key, 'education', school.value.school, () => problemsOf(school) ?? alreadyHeld),
    ),
    ...preview.certifications.map((certification) =>
      item(
        certification.key,
        'certification',
        certification.value.name,
        () => problemsOf(certification) ?? alreadyHeld,
      ),
    ),
  ];
  return [...roleItems, ...projects, ...credentials];
}
