import * as AgentStats from '@repo/bank/contract/agent-stats';
import type { Fact, Project, ProjectTechnology, Role } from '@repo/bank/contract/bank';

/**
 * The bank as a tree: each role with its projects, and each project with its
 * facts. The studio and the public read build it with this one function, so
 * both show the same order. The tree derives from the records; nothing
 * stores it.
 */

export type ProjectNode = { readonly project: Project; readonly facts: ReadonlyArray<Fact> };
export type RoleNode = { readonly role: Role; readonly projects: ReadonlyArray<ProjectNode> };

export type BankTree = {
  /** Roles in display order, with their projects. */
  readonly roles: ReadonlyArray<RoleNode>;
  /** The projects that belong to no employer, in the order the owner added them. */
  readonly outside: ReadonlyArray<ProjectNode>;
};

/** A month that sorts after every real one: a role with no end, or with no start yet. */
const latest = '9999-12';

/** UUID prefix shared by every record emitted by a single bank import run. */
const importBasePattern =
  /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:-(\d{3,}))?$/iu;

function parseImportId(id: string): { readonly group: string; readonly seq: bigint } {
  const match = importBasePattern.exec(id);
  if (!match?.[1]) {
    return { group: id, seq: 0n };
  }
  return {
    group: match[1].toLowerCase(),
    seq: match[2] === undefined ? -1n : BigInt(match[2]),
  };
}

/**
 * Total-order sort inside a parent: items sharing one UUID import base sort
 * together at the earliest `createdAt` in that import run (in numeric suffix order),
 * eliminating pairwise transitivity cycles when server acks arrive staggered.
 */
export function sortByCreation<T extends { readonly createdAt: string; readonly id: string }>(
  items: ReadonlyArray<T>,
): T[] {
  const minCreatedAt = new Map<string, string>();
  const keyed = items.map((item) => {
    const { group, seq } = parseImportId(item.id);
    const prev = minCreatedAt.get(group);
    if (prev === undefined || item.createdAt.localeCompare(prev) < 0) {
      minCreatedAt.set(group, item.createdAt);
    }
    return { item, group, seq };
  });
  return keyed
    .toSorted((a, b) => {
      const timeA = minCreatedAt.get(a.group) ?? a.item.createdAt;
      const timeB = minCreatedAt.get(b.group) ?? b.item.createdAt;
      let seqOrder = 0;
      if (a.seq < b.seq) {
        seqOrder = -1;
      } else if (a.seq > b.seq) {
        seqOrder = 1;
      }
      return (
        timeA.localeCompare(timeB) ||
        a.group.localeCompare(b.group) ||
        seqOrder ||
        a.item.id.localeCompare(b.item.id)
      );
    })
    .map((entry) => entry.item);
}

/**
 * The order of the roles: newest first. A role that the owner holds now
 * comes first, then the one that ended last, then the one that started
 * last. A role with no start yet is new, so it comes first too.
 */
export function newestFirst(a: Role, b: Role): number {
  return (
    (b.end || latest).localeCompare(a.end || latest) ||
    (b.start || latest).localeCompare(a.start || latest) ||
    b.createdAt.localeCompare(a.createdAt) ||
    a.id.localeCompare(b.id)
  );
}

/**
 * Keep the supplied role order. A project whose role is gone, and a fact whose
 * project is gone, are left out: a delete removes the parent first, and the
 * server removes the rest a moment later.
 */
export function groupByRole(
  roles: ReadonlyArray<Role>,
  projects: ReadonlyArray<Project>,
  facts: ReadonlyArray<Fact>,
): BankTree {
  const factsByProject = new Map<string, Fact[]>();
  for (const fact of facts) {
    factsByProject.set(fact.projectId, [...(factsByProject.get(fact.projectId) ?? []), fact]);
  }
  const projectsByRole = new Map<string, Project[]>();
  for (const project of projects) {
    projectsByRole.set(project.roleId, [...(projectsByRole.get(project.roleId) ?? []), project]);
  }
  const projectNodes = (roleId: string): ProjectNode[] =>
    sortByCreation(projectsByRole.get(roleId) ?? []).map((project) => ({
      project,
      facts: sortByCreation(factsByProject.get(project.id) ?? []),
    }));
  return {
    roles: roles.map((role) => ({ role, projects: projectNodes(role.id) })),
    outside: projectNodes(''),
  };
}

/** Apply the bank's display order before attaching projects and facts. */
export function bankTree(
  roles: ReadonlyArray<Role>,
  projects: ReadonlyArray<Project>,
  facts: ReadonlyArray<Fact>,
): BankTree {
  return groupByRole(roles.toSorted(newestFirst), projects, facts);
}

/** Each project of the tree, with its role, or null for a project of no employer. */
export function projectsIn(
  tree: BankTree,
): ReadonlyArray<ProjectNode & { readonly role: Role | null }> {
  return [
    ...tree.roles.flatMap((node) =>
      node.projects.map((project) => ({ ...project, role: node.role })),
    ),
    ...tree.outside.map((project) => ({ ...project, role: null })),
  ];
}

/** The number of facts in the tree. A fact whose project is gone does not count. */
export function factCountOf(tree: BankTree): number {
  return projectsIn(tree).reduce((sum, node) => sum + node.facts.length, 0);
}

/**
 * A short mark of the state of the bank: the count of each kind and the
 * latest change. An edit, an add or a delete changes it. A fit rating keeps
 * the mark of the bank it read, so the studio can tell that the bank changed
 * since. The studio and the server both compute it, from the same records.
 *
 * A fit rating reads the confirmed technologies too, so it passes them: the
 * mark then counts them, and a confirmed, removed or dismissed technology
 * changes it. A suggestion does not count. A resume reads no technology and
 * passes none, so its mark stays as it was.
 *
 * A daily refresh of the agent stats rewrites the numbers of their facts.
 * Their time does not count, only their number, so a refresh does not flag
 * every rating and resume as stale: a line that quotes a stats fact follows
 * it, and a reworded line hides on its own basis. See `followedFact` in
 * `packages/jobs/contract/resume-grounding.ts`. A fact that a refresh adds
 * or removes still changes the count, and so the mark.
 */
export function bankVersionOf(
  roles: ReadonlyArray<Role>,
  projects: ReadonlyArray<Project>,
  facts: ReadonlyArray<Fact>,
  technologies?: ReadonlyArray<ProjectTechnology>,
): string {
  const confirmed = technologies?.filter((chip) => chip.status === 'confirmed') ?? [];
  const ownFacts = facts.filter((fact) => !AgentStats.isStatsFact(fact));
  let lastChange = '';
  for (const item of [...roles, ...projects, ...ownFacts, ...confirmed]) {
    if (item.updatedAt > lastChange) {
      lastChange = item.updatedAt;
    }
  }
  const counts = [roles.length, projects.length, facts.length];
  return `${(technologies ? [...counts, confirmed.length] : counts).join('.')}:${lastChange}`;
}
