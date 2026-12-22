import * as ContractFields from '@repo/sync/contract/fields';

/**
 * The kinds of role: a `job` at an employer, or a `side` project of the
 * owner's own, such as a personal app. A side role reuses the role's fields:
 * `employer` is the side project's name, `title` is the owner's part, such
 * as "Creator", `website` is its public link and `start` and `end` are its
 * months. Its projects are the parts of the side project. A side role is
 * never an employer: the level check reads no side role, and a resume puts
 * it under Projects.
 */
export const roleKinds = ['job', 'side'] as const;
export type RoleKind = (typeof roleKinds)[number];

/** The field of a role's kind, in a record and in a command's input. */
export const roleKindField = ContractFields.oneOf(...roleKinds);

/** The kind of a role. A role saved before kinds is a job. */
export const roleKindOf = (role: { readonly kind?: RoleKind | null }): RoleKind =>
  role.kind ?? 'job';

/** Whether a role is a side project of the owner's own, not a job at an employer. */
export const isSideRole = (role: { readonly kind?: RoleKind | null }): boolean =>
  roleKindOf(role) === 'side';

/**
 * The kind that a bank-import block names, where a missing one is a job, or
 * the problem of any other value.
 */
export function importedKindOf(value: unknown): RoleKind | { readonly problem: string } {
  if (value === undefined || value === null) {
    return 'job';
  }
  return (
    roleKinds.find((kind) => kind === value) ?? {
      problem: `The kind is ${JSON.stringify(value)}. Write "job" for work at an employer, or "side" for a side project of your own.`,
    }
  );
}
