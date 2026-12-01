import type { Fact, Project, ProjectTechnology, Role } from '@repo/bank/contract/bank';
import { bankTree } from '@repo/bank/contract/tree';
import type { ProjectNode } from '@repo/bank/contract/tree';
import { list, optional, shape } from '@repo/sync/contract/fields';
import type { TypeOf } from '@repo/sync/contract/fields';

/**
 * The public form of the bank: the one function that decides what a visitor
 * may get from it. A private role hides itself and everything under it. A
 * private project hides itself and its facts. A private fact hides itself.
 * The public route sends this form and nothing else, and the public page
 * checks each answer against these fields before it reads it.
 */

const publicProject = shape({
  name: 'string',
  context: 'string',
  action: 'string',
  result: 'string',
  learning: 'string',
  facts: list('string'),
  technologies: optional(list('string')),
  active: 'boolean?',
});

/**
 * The fields of the public bank. It holds no ID, no "Private" mark, no time
 * and no count, so nothing in it tells what was left out. `projects` holds
 * the projects that belong to no employer. A month is `YYYY-MM` or '', and
 * an empty `end` is a role that the owner holds now. `website` is the
 * employer's `https://` origin, or ''. `technologies` holds the names of the
 * confirmed technologies of a project, by name, and `active` is its switch
 * "Actively working on". Both came after the first release, so they are
 * optional.
 */
export const publicBankFields = {
  roles: list(
    shape({
      employer: 'string',
      website: 'string',
      title: 'string',
      start: 'string',
      end: 'string',
      projects: list(publicProject),
    }),
  ),
  projects: list(publicProject),
} as const;
export type PublicBank = TypeOf<typeof publicBankFields>;
export type PublicBankProject = PublicBank['projects'][number];

/** The names of the confirmed technologies of each project, by name. */
export function confirmedNames(technologies: ReadonlyArray<ProjectTechnology>) {
  const names = new Map<string, Array<string>>();
  for (const chip of technologies.filter((item) => item.status === 'confirmed')) {
    names.set(chip.projectId, [...(names.get(chip.projectId) ?? []), chip.name]);
  }
  return (projectId: string) =>
    (names.get(projectId) ?? []).toSorted((a, b) =>
      a.localeCompare(b, 'en', { sensitivity: 'base' }),
    );
}

/**
 * A project as a visitor may see it: each part trimmed, only its public
 * facts with text, and its confirmed technologies.
 */
function publicProjectOf(
  { project, facts }: ProjectNode,
  namesOf: (projectId: string) => Array<string>,
): PublicBankProject {
  return {
    name: project.name.trim(),
    context: project.context.trim(),
    action: project.action.trim(),
    result: project.result.trim(),
    learning: project.learning.trim(),
    facts: facts
      .filter((fact) => !fact.private)
      .map((fact) => fact.text.trim())
      .filter((text) => text !== ''),
    technologies: namesOf(project.id),
    active: project.active ?? false,
  };
}

/**
 * The bank as a visitor may see it, in the order of the studio. A project
 * whose role is gone, and a fact whose project is gone, are left out with
 * it. A technology goes only with its public project, and only once the
 * owner confirmed it.
 */
export function publicBankOf(
  roles: ReadonlyArray<Role>,
  projects: ReadonlyArray<Project>,
  facts: ReadonlyArray<Fact>,
  technologies: ReadonlyArray<ProjectTechnology> = [],
): PublicBank {
  const tree = bankTree(roles, projects, facts);
  const namesOf = confirmedNames(technologies);
  const publicProjectsOf = (nodes: ReadonlyArray<ProjectNode>) =>
    nodes.filter((node) => !node.project.private).map((node) => publicProjectOf(node, namesOf));
  return {
    roles: tree.roles
      .filter((node) => !node.role.private)
      .map((node) => ({
        employer: node.role.employer.trim(),
        website: node.role.website ?? '',
        title: node.role.title.trim(),
        start: node.role.start,
        end: node.role.end,
        projects: publicProjectsOf(node.projects),
      })),
    projects: publicProjectsOf(tree.outside),
  };
}
