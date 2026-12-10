import { isStatsFact } from '@repo/bank/contract/agent-stats';
import { statsShapeOf } from '@repo/bank/contract/agent-stats-facts';
import type { Fact, Project, ProjectTechnology, Role } from '@repo/bank/contract/bank';
import type { Certification, Education } from '@repo/bank/contract/credentials';
import { isSideRole } from '@repo/bank/contract/role-kind';
import { resumeLimits } from '@repo/jobs/contract/resume';
import type { ResumeLine } from '@repo/jobs/contract/resume';
import { claimProblem, monthNames, normalized } from '@repo/jobs/contract/resume-claims';

/**
 * The check of a resume line against its sources, which the server runs
 * before a resume is complete and on each edit, and the screen runs again on
 * the current bank. Its sources are the facts it names, with the rows of
 * their projects and roles: the role's title, standard title, employer,
 * legal name, location and dates, the project's name, scope and confirmed
 * technologies. A side role adds one more source, which says that it is a
 * side project and not an employer: the model's check reads it, and a role
 * that turns into a side project, or back, changes the basis of each
 * reworded line about it, so the screen hides the line until it is written
 * or checked again. A Summary line adds the profile's headline and pitch,
 * each school and certification, and the career envelope: the title,
 * standard title, employer, legal name and dates of each job the resume
 * keeps (not a side role, not one marked `omit`), and the confirmed
 * technologies of the projects of the roles it keeps. So a summary of the
 * career arc passes on the server and the screen alike, and a title,
 * employer, number or technology the bank does not hold is still refused.
 * Two rules hold a line:
 *
 * - A quote: the line matches a whole fact it names or one complete sentence
 *   of it, with or without a final period. No model checks it.
 * - A reworded line: each number, date, name, title and technology in it
 *   stands in its sources (`claimProblem`), and the model's check finds that
 *   it states nothing they do not. The server runs that check; see
 *   `service/resume.ts`.
 */

const sentenceSegmenter = new Intl.Segmenter('en', { granularity: 'sentence' });
const withoutPeriod = (text: string) => text.replace(/(?<!\.)\.$/u, '');
// The segmenter may split "the U.S. Navy" or "Acme Inc. North". Leave those
// ambiguous boundaries to the model so a quote cannot cut off a qualifier.
const abbreviationEnd =
  /(?<!\p{L})(?:\p{L}|mr|mrs|ms|dr|prof|sr|jr|st|vs|etc|co|inc|ltd|corp)\.["')\]]*$/iu;

/** The normalized sentences of a text, without cuts at likely abbreviations. */
export function sentencesOf(text: string): ReadonlyArray<string> {
  const fact = normalized(text);
  const sentences: Array<string> = [];
  let start = 0;
  for (const { segment, index } of sentenceSegmenter.segment(fact)) {
    const end = index + segment.length;
    if (end < fact.length && abbreviationEnd.test(segment.trimEnd())) {
      continue;
    }
    sentences.push(fact.slice(start, end).trim());
    start = end;
  }
  return sentences;
}

function quoteOf(fact: string, text: string) {
  if (!text || !fact.includes(text)) {
    return false;
  }
  return (
    withoutPeriod(fact) === text ||
    sentencesOf(fact).some((sentence) => withoutPeriod(sentence) === text)
  );
}

/** Whether the text quotes a whole cited fact or one of its complete sentences. */
export function quotesFact(
  text: string,
  factIds: ReadonlyArray<string>,
  facts: ReadonlyMap<string, string>,
): boolean {
  const said = withoutPeriod(normalized(text));
  return factIds.some((id) => quoteOf(normalized(facts.get(id) ?? ''), said));
}

/** The bank and the profile, as the check reads them. The server and the screen pass the same records. */
export type GroundingBank = {
  readonly roles: ReadonlyArray<Role>;
  readonly projects: ReadonlyArray<Project>;
  readonly facts: ReadonlyArray<Fact>;
  readonly technologies: ReadonlyArray<ProjectTechnology>;
  readonly profile: { readonly headline: string; readonly pitch: string };
  /** The schools and certifications, which a Summary line may name. A bank without them passes none. */
  readonly education?: ReadonlyArray<Education>;
  readonly certifications?: ReadonlyArray<Certification>;
};

/** A bank month such as 2021-03 as the words a line may use for it: "Mar 2021", "March 2021". */
function monthWords(value: string): ReadonlyArray<string> {
  const [, year, month] = /^(\d{4})-(\d{2})$/u.exec(value) ?? [];
  const names = monthNames[Number(month) - 1];
  if (year && names) {
    return names.map((name) => `${name} ${year}`);
  }
  return value ? [value] : [];
}

/** The source of a side role: what it is, so no line may call it an employer. */
export const sideSource = (name: string) =>
  `${name.trim() || 'This'} is a side project of the person's own, not an employer or a job.`;

/** FNV-1a, 32 bits. Older lines hashed the sources without sorting. */
function hashSources(sources: ReadonlyArray<string>): string {
  let hash = 0x81_1c_9d_c5;
  for (const char of sources.join('\n')) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01_00_01_93) >>> 0;
  }
  return hash.toString(36).slice(0, resumeLimits.basis);
}

/** Whether a resume keeps a role: it is in the bank and not marked `omit`. */
const keptRole = (role: Role | undefined) => role !== undefined && role.resumeRole !== 'omit';

/** One attributed source line per kept job, so title–employer–date pairings stay bound in both the verifier and the basis hash. */
function roleSource(role: Role): string {
  const titles = [
    ...new Set([role.title, role.standardTitle ?? ''].map((v) => v.trim()).filter(Boolean)),
  ];
  const employers = [
    ...new Set([role.employer, role.legalName ?? ''].map((v) => v.trim()).filter(Boolean)),
  ];
  const start = monthWords(role.start)[0] ?? '';
  const end = role.end ? (monthWords(role.end)[0] ?? '') : 'Present';
  const dates = start || role.end ? `, ${start || 'start'} to ${end}` : '';
  return `Job: ${titles.join(' / ') || 'role'} at ${employers.join(' / ') || 'employer'}${dates}`;
}

/** Where the project of a fact belongs: a job, a side project, or no role. */
export type FactPlace = 'job' | 'side' | 'none';

/**
 * The text of each fact by its ID, and a function that gives the sources of
 * a line: the texts of the facts it names and the rows of their projects and
 * roles, with the headline, the pitch and the schools and certifications for
 * a Summary line. An empty row adds nothing, so a line from before a field
 * keeps its basis until the owner fills the field. Null when a named
 * fact is not in the bank, or an experience line names none.
 */
export function groundingOf(bank: GroundingBank) {
  const facts = new Map(bank.facts.map((fact) => [fact.id, fact]));
  const factTexts = new Map(bank.facts.map((fact) => [fact.id, fact.text]));
  const projects = new Map(bank.projects.map((project) => [project.id, project]));
  const roles = new Map(bank.roles.map((role) => [role.id, role]));
  const rowsOf = (
    project: Project | undefined,
    chips: ReadonlyArray<ProjectTechnology>,
  ): ReadonlyArray<string> => {
    if (!project) {
      return [];
    }
    const role = roles.get(project.roleId);
    const technologies = chips.filter(
      (chip) => chip.projectId === project.id && chip.status === 'confirmed',
    );
    return [
      project.name,
      project.teamSize ?? '',
      project.partners ?? '',
      project.reach ?? '',
      ...technologies.map((chip) => chip.name),
      ...(role && isSideRole(role) ? [sideSource(role.employer)] : []),
      ...(role
        ? [
            role.title,
            role.standardTitle ?? '',
            role.employer,
            role.legalName ?? '',
            role.location ?? '',
            ...monthWords(role.start),
            ...monthWords(role.end),
          ]
        : []),
    ];
  };
  const credentials = [
    ...(bank.education ?? []).flatMap((school) => [
      school.school,
      school.degree,
      school.field,
      school.honors,
      ...monthWords(school.start),
      ...monthWords(school.end),
    ]),
    ...(bank.certifications ?? []).flatMap((item) => [item.name, item.issuer, item.year]),
  ];
  const jobRoles = bank.roles.filter((role) => keptRole(role) && !isSideRole(role));
  const jobRoleIds = new Set(jobRoles.map((role) => role.id));
  const techByScope = (onlyJobs: boolean) => {
    const byOwner = new Map<string, Set<string>>();
    for (const chip of bank.technologies) {
      if (chip.status !== 'confirmed') {
        continue;
      }
      const project = projects.get(chip.projectId);
      if (!project) {
        continue;
      }
      const role = roles.get(project.roleId);
      const isJob = project.roleId !== '' && jobRoleIds.has(project.roleId);
      const isSide = role !== undefined && isSideRole(role) && keptRole(role);
      const isOutside = project.roleId === '';
      if (onlyJobs ? !isJob : !isSide && !isOutside) {
        continue;
      }
      const label = isJob
        ? `Job technologies (${role?.employer.trim() || 'employer'})`
        : `Side project technologies (${role?.employer.trim() || project.name.trim() || 'project'})`;
      const names = byOwner.get(label) ?? new Set<string>();
      names.add(chip.name.trim());
      byOwner.set(label, names);
    }
    return [...byOwner.entries()].map(
      ([label, names]) => `${label}: ${[...names].filter(Boolean).toSorted().join(', ')}`,
    );
  };
  const jobCareer = [...jobRoles.map(roleSource), ...techByScope(true)];
  const sideCareer = techByScope(false);
  /** The places of a line's cited facts, used both for `placesOf` and Summary envelope scoping. */
  const factPlaces = (factIds: ReadonlyArray<string>): ReadonlySet<FactPlace> =>
    new Set(
      factIds.flatMap((id): Array<FactPlace> => {
        const fact = facts.get(id);
        if (!fact) {
          return [];
        }
        const role = roles.get(projects.get(fact.projectId)?.roleId ?? '');
        if (!role) {
          return ['none'];
        }
        return [isSideRole(role) ? 'side' : 'job'];
      }),
    );
  /** The sources of a line. `envelope` false gives a Summary line's sources from before the career envelope. */
  const sourceTexts = (
    line: Pick<ResumeLine, 'part' | 'factIds'>,
    chips: ReadonlyArray<ProjectTechnology>,
    envelope = true,
  ): ReadonlyArray<string> | null => {
    const cited = [...new Set(line.factIds)].map((id) => facts.get(id));
    if (
      cited.some((fact) => fact === undefined) ||
      (cited.length === 0 && line.part !== 'Summary')
    ) {
      return null;
    }
    const texts = cited.flatMap((fact) =>
      fact ? [fact.text, ...rowsOf(projects.get(fact.projectId), chips)] : [],
    );
    const places = factPlaces(line.factIds);
    // A Summary citing a side project never receives job headers so side work cannot claim an employer.
    let careerSources: ReadonlyArray<string> = [];
    if (envelope) {
      careerSources = places.has('side') ? sideCareer : jobCareer;
    }
    const profile =
      line.part === 'Summary'
        ? [bank.profile.headline, bank.profile.pitch, ...credentials, ...careerSources]
        : [];
    return [...new Set([...texts, ...profile].map(normalized).filter(Boolean))];
  };
  const technologiesByCreation = bank.technologies.toSorted((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  const sourcesOf = (line: Pick<ResumeLine, 'part' | 'factIds'>) =>
    sourceTexts(line, bank.technologies)?.toSorted() ?? null;
  const matchesLegacyBasis = (line: ResumeLine) => {
    if (!line.basis) {
      return false;
    }
    // Older lines hashed sources in bank order. SQLite's project index reads
    // chips in insertion order within each project, which IndexedDB may not
    // preserve. Try that order by creation time as well as the raw order.
    // None of them held the career envelope, so a Summary line checked
    // before it also matches its sorted sources without the envelope.
    const matches = (chips: ReadonlyArray<ProjectTechnology>) => {
      const legacy = sourceTexts(line, chips, false);
      return legacy !== null && line.basis === hashSources(legacy);
    };
    const unenveloped =
      line.part === 'Summary' ? sourceTexts(line, bank.technologies, false) : null;
    return (
      matches(bank.technologies) ||
      matches(technologiesByCreation) ||
      (unenveloped !== null && line.basis === hashSources(unenveloped.toSorted()))
    );
  };
  /** Where each cited fact belongs, by its role; a fact not in the bank is left out. */
  const placesOf = factPlaces;
  /** The parent of each cited fact: its role, or its project when it has no role. */
  const parentsOf = (factIds: ReadonlyArray<string>): ReadonlySet<string> =>
    new Set(
      factIds.flatMap((id) => {
        const project = projects.get(facts.get(id)?.projectId ?? '');
        if (!project) {
          return [];
        }
        return [roles.has(project.roleId) ? `role:${project.roleId}` : `project:${project.id}`];
      }),
    );
  /**
   * The current text of the stats fact that a line quotes whole, at this or an
   * earlier refresh: a fact of the agent stats that the line cites, whose
   * shape (`statsShapeOf`, its words with each number, amount and month name
   * masked) is the line's. Null for any other line.
   */
  const followedFact = (line: Pick<ResumeLine, 'text' | 'factIds'>): string | null => {
    const shape = statsShapeOf(line.text);
    const fact = line.factIds
      .map((id) => facts.get(id))
      .find((cited) => cited && isStatsFact(cited) && statsShapeOf(cited.text) === shape);
    return fact?.text ?? null;
  };
  return { factTexts, sourcesOf, placesOf, parentsOf, followedFact, matchesLegacyBasis };
}

/** The refusal of a line that cites work at an employer and a side project together. */
export const mixesSideAndJob =
  'This line joins work at an employer with a side project. A resume keeps them apart.';

/** The refusal of a bullet that cites facts of two roles, or of a role and a project of no role. */
export const mixesParents =
  'This line joins work from two places. Each bullet sits under one role or project, so it keeps to the facts of one.';

/**
 * Why the facts of a line do not belong together, or null. No line joins
 * work at an employer with a side project. A bullet keeps to the facts of
 * one parent, a role or a project of no role, since the resume puts it under
 * the parent of its first fact: work of an earlier role must never read as
 * work at the current one. A Summary line may join any facts but those two.
 */
export function mixProblem(
  line: Pick<ResumeLine, 'part' | 'factIds'>,
  grounding: ReturnType<typeof groundingOf>,
): string | null {
  const places = grounding.placesOf(line.factIds);
  if (places.has('job') && places.has('side')) {
    return mixesSideAndJob;
  }
  return line.part !== 'Summary' && grounding.parentsOf(line.factIds).size > 1
    ? mixesParents
    : null;
}

/** A short, order-independent hash, so a stored line can tell that its sources changed. */
export function basisOf(sources: ReadonlyArray<string>): string {
  return hashSources(sources.toSorted());
}

/**
 * Whether the current bank still supports a stored line, so the screen and
 * the exports may show it: its facts are in the bank, its check has ended,
 * its facts belong together (`mixProblem`), and it quotes a fact it names,
 * follows a stats fact (see `currentLine`), or its sources are the ones it
 * was checked against and still hold its claims.
 */
export function groundedLine(line: ResumeLine, grounding: ReturnType<typeof groundingOf>): boolean {
  const sources = grounding.sourcesOf(line);
  if (!sources || line.checking) {
    return false;
  }
  if (mixProblem(line, grounding)) {
    return false;
  }
  if (
    grounding.followedFact(line) !== null ||
    quotesFact(line.text, line.factIds, grounding.factTexts)
  ) {
    return true;
  }
  return (
    (line.basis === basisOf(sources) || grounding.matchesLegacyBasis(line)) &&
    claimProblem(line.text, sources) === null
  );
}

/**
 * The line as the screen and the exports show it. The agent stats refresh
 * their facts each day, so a line that quoted a stats fact whole follows
 * that fact: it shows the fact's current text, and so never states a number
 * that no current fact holds, and never hides for a refresh alone. Every
 * other line shows as stored; a reworded line about a stats fact hides once
 * its numbers change, by its basis.
 */
export function currentLine<L extends ResumeLine>(
  line: L,
  grounding: ReturnType<typeof groundingOf>,
): L {
  const followed = grounding.followedFact(line);
  return followed === null || followed === line.text ? line : { ...line, text: followed };
}
