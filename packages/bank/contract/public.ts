import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import { bankTree } from '@repo/bank/contract/tree';
import type { ProjectNode } from '@repo/bank/contract/tree';
import { list, shape } from '@repo/sync/contract/fields';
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
});

/**
 * The fields of the public bank. It holds no ID, no "Private" mark, no time
 * and no count, so nothing in it tells what was left out. `projects` holds
 * the projects that belong to no employer. A month is `YYYY-MM` or '', and
 * an empty `end` is a role that the owner holds now. `website` is the
 * employer's `https://` origin, or ''.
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

/** A project as a visitor may see it: each part trimmed, and only its public facts with text. */
function publicProjectOf({ project, facts }: ProjectNode): PublicBankProject {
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
  };
}

const publicProjectsOf = (nodes: ReadonlyArray<ProjectNode>) =>
  nodes.filter((node) => !node.project.private).map(publicProjectOf);

/**
 * The bank as a visitor may see it, in the order of the studio. A project
 * whose role is gone, and a fact whose project is gone, are left out with
 * it.
 */
export function publicBankOf(
  roles: ReadonlyArray<Role>,
  projects: ReadonlyArray<Project>,
  facts: ReadonlyArray<Fact>,
): PublicBank {
  const tree = bankTree(roles, projects, facts);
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
