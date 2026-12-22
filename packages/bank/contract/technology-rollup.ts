import type { Project, ProjectTechnology, Role } from '@repo/bank/contract/bank';
import type { TechnologyKind } from '@repo/bank/contract/catalog';
import * as Technologies from '@repo/bank/contract/technologies';
import * as Tree from '@repo/bank/contract/tree';

/**
 * The technologies of the bank, rolled up from the confirmed ones of each
 * project: how many projects use each one, which projects, the latest
 * first, and under which roles. The studio, the fit rating and the public
 * chat read this one function, so they count the same way. Only a confirmed
 * technology counts; a suggestion and a dismissed one never do. Each counts
 * by `matchKeyOf`, so an entry typed before the catalog knew it counts as
 * the catalog entry.
 */

/** One technology across the projects that use it. */
export type TechnologyUse = {
  readonly key: string;
  /** The name of the latest project's chip, such as "Next.js". */
  readonly name: string;
  /** The catalog kind, or null for a name the catalog lacks. */
  readonly kind: TechnologyKind | null;
  /** The number of projects that use it. */
  readonly count: number;
  /** The IDs of those projects, the latest first (see `latestFirst`). */
  readonly projectIds: ReadonlyArray<string>;
  /** The IDs of the roles of those projects, the newest first. A project of no employer adds none. */
  readonly roleIds: ReadonlyArray<string>;
};

/**
 * The order of the latest projects. A project that the owner marked
 * "Actively working on" comes first. Then each project by the dates of its
 * role: a role held now first, then the one that ended last, then the one
 * that started last. A project of no employer that is not active comes
 * last, as does one whose role is gone. Projects of one role keep the
 * newest added first.
 */
export function latestFirst(
  projects: ReadonlyArray<Project>,
  roles: ReadonlyArray<Role>,
): ReadonlyArray<Project> {
  const roleOf = new Map(roles.map((role) => [role.id, role]));
  return projects.toSorted((a, b) => {
    const roleA = roleOf.get(a.roleId);
    const roleB = roleOf.get(b.roleId);
    const active = Number(b.active ?? false) - Number(a.active ?? false);
    if (active !== 0) {
      return active;
    }
    if (roleA && roleB && roleA !== roleB) {
      return Tree.newestFirst(roleA, roleB);
    }
    if (Boolean(roleA) !== Boolean(roleB)) {
      return roleA ? -1 : 1;
    }
    return b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id);
  });
}

/**
 * The confirmed technologies of these projects, the most used first. A tie
 * goes to the one whose latest project is the latest, then by name. A
 * technology of a project that is not in `projects` does not count, so a
 * caller narrows `projects` to narrow the roll-up, as
 * `publicTechnologiesOf` does.
 */
export function technologiesOf(
  projects: ReadonlyArray<Project>,
  roles: ReadonlyArray<Role>,
  technologies: ReadonlyArray<ProjectTechnology>,
): ReadonlyArray<TechnologyUse> {
  const ordered = latestFirst(projects, roles);
  const rank = new Map(ordered.map((project, position) => [project.id, position]));
  const roleRank = new Map(
    roles.toSorted(Tree.newestFirst).map((role, position) => [role.id, position] as const),
  );
  const projectOf = new Map(projects.map((project) => [project.id, project]));
  const chips = new Map<string, ProjectTechnology[]>();
  for (const chip of technologies) {
    if (chip.status === 'confirmed' && rank.has(chip.projectId)) {
      const key = Technologies.matchKeyOf(chip);
      chips.set(key, [...(chips.get(key) ?? []), chip]);
    }
  }
  const uses = [...chips.entries()].map(([key, list]): TechnologyUse => {
    const sorted = list.toSorted(
      (a, b) => (rank.get(a.projectId) ?? 0) - (rank.get(b.projectId) ?? 0),
    );
    const projectIds = [...new Set(sorted.map((chip) => chip.projectId))];
    const roleIds = [
      ...new Set(
        projectIds
          .map((id) => projectOf.get(id)?.roleId ?? '')
          .filter((roleId) => roleRank.has(roleId)),
      ),
    ].toSorted((a, b) => (roleRank.get(a) ?? 0) - (roleRank.get(b) ?? 0));
    return {
      key,
      name: sorted[0]?.name ?? key,
      kind: Technologies.kindOf(key),
      count: projectIds.length,
      projectIds,
      roleIds,
    };
  });
  return uses.toSorted(
    (a, b) =>
      b.count - a.count ||
      (rank.get(a.projectIds[0] ?? '') ?? 0) - (rank.get(b.projectIds[0] ?? '') ?? 0) ||
      a.name.localeCompare(b.name),
  );
}

/**
 * The projects and roles that a visitor may see: a public role, and a public
 * project of no employer or of a public role. `publicTechnologiesOf` counts
 * from these, and the public chat orders the latest projects from them.
 */
export function publicProjectsOf(
  projects: ReadonlyArray<Project>,
  roles: ReadonlyArray<Role>,
): { readonly projects: ReadonlyArray<Project>; readonly roles: ReadonlyArray<Role> } {
  const publicRoles = roles.filter((role) => !role.private);
  const shown = new Set(publicRoles.map((role) => role.id));
  return {
    projects: projects.filter(
      (project) => !project.private && (project.roleId === '' || shown.has(project.roleId)),
    ),
    roles: publicRoles,
  };
}

/**
 * The roll-up that a visitor may see. A private project, a project of a
 * private role and a project whose role is gone are left out, with their
 * technologies, and so is a private role. The public chat counts from this
 * one, never from `technologiesOf` of the whole bank.
 */
export function publicTechnologiesOf(
  projects: ReadonlyArray<Project>,
  roles: ReadonlyArray<Role>,
  technologies: ReadonlyArray<ProjectTechnology>,
): ReadonlyArray<TechnologyUse> {
  const shown = publicProjectsOf(projects, roles);
  return technologiesOf(shown.projects, shown.roles, technologies);
}
