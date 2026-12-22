import type { Project, ProjectTechnology, Role } from '@repo/bank/contract/bank';
import * as PublicBank from '@repo/bank/contract/public';
import * as TechnologyRollup from '@repo/bank/contract/technology-rollup';

/**
 * The technology summary of the public chat: the confirmed technologies of
 * the public projects, counted on the server. It lives apart from
 * `public.ts`, which the public page loads, since the roll-up brings the
 * catalog with it.
 */
/** One project of the technology summary: its name, and whether the owner is actively working on it. */
export type PublicSummaryProject = { readonly name: string; readonly active: boolean };

/** One technology that public projects use, counted from them. */
export type PublicTechnology = {
  readonly key: string;
  readonly name: string;
  /** The exact number of public projects that use it. */
  readonly count: number;
  /**
   * Its latest public projects, the latest first: the active ones, then up
   * to `summaryLimits.latest` in all.
   */
  readonly latest: ReadonlyArray<PublicSummaryProject>;
};

/**
 * The technologies of the public projects, counted by the server, so the
 * public chat reads exact numbers and never counts by itself.
 * `technologies` holds every one, the most used first. `latestProjects`
 * holds the latest public projects that have a confirmed technology, each
 * with the names of them.
 */
export type PublicTechnologySummary = {
  readonly technologies: ReadonlyArray<PublicTechnology>;
  readonly latestProjects: ReadonlyArray<
    PublicSummaryProject & { readonly technologies: ReadonlyArray<string> }
  >;
};

/** A project as the summary names it, with a word for one with no name. */
const summaryProject = (project: Project): PublicSummaryProject => ({
  name: project.name.trim() || 'Untitled',
  active: project.active ?? false,
});

/** How many projects the summary names: for each technology, and in the latest projects. */
export const summaryLimits = { latest: 3, latestProjects: 5 } as const;

/**
 * The technology summary that a visitor may get. It counts with
 * `publicTechnologiesOf`, so a private project, a project of a private role
 * and its technologies never count, and only a confirmed technology does.
 */
export function publicTechnologySummaryOf(
  roles: ReadonlyArray<Role>,
  projects: ReadonlyArray<Project>,
  technologies: ReadonlyArray<ProjectTechnology>,
): PublicTechnologySummary {
  const shown = TechnologyRollup.publicProjectsOf(projects, roles);
  const projectOf = new Map(shown.projects.map((project) => [project.id, project]));
  const uses = TechnologyRollup.publicTechnologiesOf(projects, roles, technologies).map(
    (use): PublicTechnology => {
      const latest = use.projectIds.flatMap((id) => {
        const project = projectOf.get(id);
        return project ? [project] : [];
      });
      const active = latest.filter((project) => project.active ?? false).length;
      return {
        key: use.key,
        name: use.name,
        count: use.count,
        latest: latest.slice(0, Math.max(summaryLimits.latest, active)).map(summaryProject),
      };
    },
  );
  const namesOf = PublicBank.confirmedNames(technologies);
  const latestProjects = TechnologyRollup.latestFirst(shown.projects, shown.roles)
    .map((project) => ({ ...summaryProject(project), technologies: namesOf(project.id) }))
    .filter((project) => project.technologies.length > 0)
    .slice(0, summaryLimits.latestProjects);
  return { technologies: uses, latestProjects };
}
