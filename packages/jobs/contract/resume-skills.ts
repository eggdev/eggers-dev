import * as Catalog from '@repo/bank/contract/catalog';
import type { TechnologyKind } from '@repo/bank/contract/catalog';
import * as Technologies from '@repo/bank/contract/technologies';
import * as TechnologyRollup from '@repo/bank/contract/technology-rollup';
import * as Tree from '@repo/bank/contract/tree';
import type { ResumeSections, ResumeSources } from '@repo/jobs/contract/resume-document';
import type { SkillGroup } from '@repo/jobs/contract/resume-format';

/** One skill of the resume: its key, its canonical name and its catalog kind, or null for none. */
export type ResumeSkill = {
  readonly key: string;
  readonly name: string;
  readonly kind: TechnologyKind | null;
};

/** The most skills a resume lists, so the section stays a short, curated list. */
export const skillLimit = 24;

/**
 * The skills of the resume: the confirmed technologies of the projects
 * behind its bullets, the posting's ones first in its order, then the most
 * used, at most `skillLimit`. A technology of a project with no bullet stays
 * off, so each skill has evidence in the experience, which Workday needs
 * since it never parses a Skills section (Workday's resume parsing concept
 * page). A name the catalog lacks, such as a library or an app the owner
 * typed, stays off too, unless the posting asks for it. A catalog
 * technology shows by its catalog name.
 */
export function skillsOf(
  sections: ResumeSections,
  sources: ResumeSources,
  postingKeys: ReadonlyArray<string>,
): ReadonlyArray<ResumeSkill> {
  const nodes = Tree.projectsIn(sources.tree);
  const factProject = new Map(
    nodes.flatMap((node) => node.facts.map((fact) => [fact.id, node.project.id] as const)),
  );
  const shownRoles = new Set(
    sections.roles
      .flatMap((section) => section.entries)
      .flatMap((entry) => entry.line.factIds.map((id) => factProject.get(id) ?? '')),
  );
  const shown = new Set([
    ...shownRoles,
    ...sections.projects
      .flatMap((section) => section.entries)
      .flatMap((entry) => entry.line.factIds.map((id) => factProject.get(id) ?? '')),
  ]);
  const experienceTechs = new Set(
    TechnologyRollup.technologiesOf(
      nodes.map((node) => node.project).filter((project) => shownRoles.has(project.id)),
      sources.tree.roles.map((node) => node.role),
      sources.technologies,
    ).map((use) => use.key),
  );
  const summaryNamed = new Set(
    Technologies.findTechnologies(sections.summary.map(({ line }) => line.text)).map(
      (match) => match.key,
    ),
  );
  const bulletNamed = new Set(
    Technologies.findTechnologies(
      sections.roles.flatMap((section) => section.entries).map(({ line }) => line.text),
    ).map((match) => match.key),
  );
  const uses = TechnologyRollup.technologiesOf(
    nodes.map((node) => node.project).filter((project) => shown.has(project.id)),
    sources.tree.roles.map((node) => node.role),
    sources.technologies,
  );
  const tierOf = (key: string) => {
    if (postingKeys.includes(key)) {
      return 0;
    }
    if (summaryNamed.has(key)) {
      return 1;
    }
    if (bulletNamed.has(key)) {
      return 2;
    }
    return experienceTechs.has(key) ? 3 : 4;
  };
  const rank = (key: string) => {
    const at = postingKeys.indexOf(key);
    return at === -1 ? postingKeys.length : at;
  };
  return uses
    .filter((use) => use.kind !== null || postingKeys.includes(use.key))
    .map((use, position) => ({ use, position }))
    .toSorted(
      (a, b) =>
        tierOf(a.use.key) - tierOf(b.use.key) ||
        rank(a.use.key) - rank(b.use.key) ||
        a.position - b.position,
    )
    .slice(0, skillLimit)
    .map(({ use }) => ({
      key: use.key,
      name: Catalog.catalog.find((entry) => entry.key === use.key)?.name ?? use.name,
      kind: use.kind,
    }));
}

/** One line of Skills: its category and its skills, such as "Languages: TypeScript, SQL". */
/**
 * The categories of Skills, in their order, each with the catalog kinds it
 * holds. A skill the catalog lacks, which only a posting brings, goes under
 * the last one.
 */
const skillCategories: ReadonlyArray<{
  readonly label: string;
  readonly kinds: ReadonlyArray<TechnologyKind | null>;
}> = [
  { label: 'Languages', kinds: ['language'] },
  { label: 'Frameworks & Libraries', kinds: ['framework', 'library'] },
  { label: 'Data & Platforms', kinds: ['database', 'platform'] },
  { label: 'Cloud & Tools', kinds: ['cloud', 'tool', null] },
];

/** The skills by category, each in the order of `skillsOf`. An empty category is left out. */
export function skillGroupsOf(skills: ReadonlyArray<ResumeSkill>): ReadonlyArray<SkillGroup> {
  return skillCategories.flatMap(({ label, kinds }) => {
    const names = skills.filter((skill) => kinds.includes(skill.kind)).map((skill) => skill.name);
    return names.length > 0 ? [{ label, names }] : [];
  });
}
