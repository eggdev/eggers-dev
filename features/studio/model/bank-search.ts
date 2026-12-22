import type { Fact } from '@repo/bank/contract/bank';
import type { BankTree, ProjectNode, RoleNode } from '@repo/bank/contract/tree';

/**
 * The search of the knowledge bank: a filter of the tree on this device. It
 * looks at the employer and the title of each role, the name of each
 * project, and the text of each fact. A text matches when it holds each word
 * of the search, in any case and any order.
 */

/** A project that the search keeps, with the facts that match, which the list shows under it. */
export type ProjectHit = ProjectNode & { readonly matches: ReadonlyArray<Fact> };
type RoleHit = {
  readonly role: RoleNode['role'];
  readonly projects: ReadonlyArray<ProjectHit>;
};
export type BankHits = {
  readonly roles: ReadonlyArray<RoleHit>;
  readonly outside: ReadonlyArray<ProjectHit>;
  /** How many roles, projects and facts matched on their own. */
  readonly count: number;
};

/** The words of a search, lower case. */
export function wordsOf(query: string): ReadonlyArray<string> {
  return query.toLowerCase().split(/\s+/u).filter(Boolean);
}

const holds = (text: string, words: ReadonlyArray<string>) => {
  const lower = text.toLowerCase();
  return words.every((word) => lower.includes(word));
};

/**
 * The tree, filtered by the words. With no words, it is the whole tree,
 * and no fact counts as a match. A role that matches keeps each of its
 * projects. A project stays when it matches, when its role matches, or when
 * one of its facts matches.
 */
export function searchBank(tree: BankTree, words: ReadonlyArray<string>): BankHits {
  let count = 0;
  const projectHits = (nodes: ReadonlyArray<ProjectNode>, roleMatched: boolean) =>
    nodes.flatMap((node) => {
      const matches = words.length > 0 ? node.facts.filter((fact) => holds(fact.text, words)) : [];
      const named = holds(node.project.name, words);
      count += matches.length + (named ? 1 : 0);
      return roleMatched || named || matches.length > 0 ? [{ ...node, matches }] : [];
    });
  const roles = tree.roles.flatMap((node) => {
    const matched = holds(`${node.role.employer} ${node.role.title}`, words);
    count += matched ? 1 : 0;
    const projects = projectHits(node.projects, matched);
    return matched || projects.length > 0 ? [{ role: node.role, projects }] : [];
  });
  const outside = projectHits(tree.outside, false);
  return { roles, outside, count };
}
