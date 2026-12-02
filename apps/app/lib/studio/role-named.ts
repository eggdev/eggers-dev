import { isSideRole, roleKindOf } from '@repo/bank/contract/role-kind';
import type { RoleKind } from '@repo/bank/contract/role-kind';
import type { BankTree, RoleNode } from '@repo/bank/contract/tree';

/*
 * The role that the owner names in the Home chat, by the employer, the side
 * project or the title, and how the chat names a role back.
 */

/** The words of a text, in lower case. */
const wordsOf = (text: string) =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** The kind of role that an answer asks for by its words, such as "side project" or "employer", if it says one. */
function kindAskedIn(words: ReadonlyArray<string>): RoleKind | undefined {
  const text = ` ${words.join(' ')} `;
  if (/ (?:side|own|personal) /u.test(text)) {
    return 'side';
  }
  return / (?:job|employer|work|worked|employed) /u.test(text) ? 'job' : undefined;
}

/** More than one role that an answer names, so the chat asks the owner to choose. */
export type RolesNamed = { readonly ambiguous: ReadonlyArray<RoleNode> };

/**
 * The role that an answer names, by whole words: every word of the answer is
 * a word of the employer, every word of the employer is in the answer, or
 * the answer is the whole title. Null for "none". Undefined when it names no
 * role, so the chat asks again instead of guessing. When a job and a side
 * project share the name, the kind the answer asks for wins, such as "my
 * side project Orbit"; when the answer asks for none, it names them all as
 * `ambiguous`, and the chat asks which one.
 */
export function roleNamed(
  bank: BankTree,
  answer: string,
): RoleNode | null | undefined | RolesNamed {
  const words = wordsOf(answer);
  if (words.length === 0 || (words.length === 1 && (words[0] === 'none' || words[0] === 'no'))) {
    return null;
  }
  const named = bank.roles.filter((node) => {
    const employer = wordsOf(node.role.employer);
    const title = wordsOf(node.role.title).join(' ');
    const byEmployer =
      employer.length > 0 &&
      (words.every((word) => employer.includes(word)) ||
        employer.every((word) => words.includes(word)));
    return byEmployer || (title !== '' && words.join(' ') === title);
  });
  const asked = kindAskedIn(words);
  const ofKind = asked ? named.filter((node) => roleKindOf(node.role) === asked) : named;
  const candidates = ofKind.length > 0 ? ofKind : named;
  if (candidates.length > 1 && new Set(candidates.map((node) => roleKindOf(node.role))).size > 1) {
    return { ambiguous: candidates };
  }
  return candidates[0];
}

/** A role as the chat names it to the owner, with its kind: "Orbit (side project)" or "Orbit (job, Engineer)". */
export const roleLabelOf = ({ role }: RoleNode) =>
  isSideRole(role)
    ? `${role.employer.trim() || 'Untitled'} (side project)`
    : `${role.employer.trim() || 'Untitled'} (job${role.title.trim() ? `, ${role.title.trim()}` : ''})`;

/** Where a project goes, as the chat says it. */
export const whereOf = (role: RoleNode | null) => {
  if (!role) {
    return 'outside any role';
  }
  return isSideRole(role.role)
    ? `under your side project ${role.role.employer.trim() || 'with no name'}`
    : `under ${role.role.title.trim() || 'your role'} at ${role.role.employer.trim() || 'an unnamed employer'}`;
};
