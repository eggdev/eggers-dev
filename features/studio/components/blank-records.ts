import type { Project, Role } from '@repo/bank/contract/bank';

/*
 * "Add a role" and "Add a project" make the record at once, so its screen
 * can save each field as the owner types. A record that the owner leaves
 * before touching it would stay in the bank as "Untitled". So each one that
 * this visit added stays a candidate until the owner touches it: a key in a
 * field, a switch, a choice, a fact or a technology. When the owner leaves
 * its screen and it is still a blank candidate, the screen deletes it. A
 * record from an earlier visit, or one the owner typed into and cleared, is
 * never a candidate.
 */
const untouched = new Set<string>();
const discarded = new Set<string>();

/** Notes a role or a project that this visit just added. */
export function markAdded(id: string): void {
  untouched.add(id);
}

/** Notes that the owner touched a record, so leaving it never deletes it. */
export function markTouched(id: string): void {
  untouched.delete(id);
}

/** Whether leaving the record's screen may delete it, once it is blank. */
export function isUntouched(id: string): boolean {
  return untouched.has(id);
}

/** Notes that leaving deleted a blank record, so its screen can say why it is gone. */
export function markDiscarded(id: string): void {
  untouched.delete(id);
  discarded.add(id);
}

/** Whether leaving the record's screen deleted it because it was blank. */
export function wasDiscarded(id: string): boolean {
  return discarded.has(id);
}

/** A role with no text, no dates, no "Private" mark and no project. */
export function isBlankRole(role: Role, projectCount: number): boolean {
  return (
    role.employer === '' &&
    role.title === '' &&
    (role.website ?? '') === '' &&
    role.start === '' &&
    role.end === '' &&
    !role.private &&
    projectCount === 0
  );
}

/** A project with no text, both switches off, no fact and no technology. */
export function isBlankProject(
  project: Project,
  factCount: number,
  technologyCount: number,
): boolean {
  return (
    project.name === '' &&
    project.context === '' &&
    project.action === '' &&
    project.result === '' &&
    project.learning === '' &&
    !(project.active ?? false) &&
    !project.private &&
    factCount === 0 &&
    technologyCount === 0
  );
}
