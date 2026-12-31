import type { ProjectTechnology, Role } from '@repo/bank/contract/bank';
import type { Certification, Education } from '@repo/bank/contract/credentials';
import type { Credentials } from '@repo/bank/contract/public';
import * as RoleKind from '@repo/bank/contract/role-kind';
import * as Tree from '@repo/bank/contract/tree';
import type { BankTree } from '@repo/bank/contract/tree';
import type { Resume } from '@repo/jobs/contract/resume';
import * as ResumeFormat from '@repo/jobs/contract/resume-format';
import type { SkillGroup } from '@repo/jobs/contract/resume-format';
import * as ResumeGrounding from '@repo/jobs/contract/resume-grounding';
import * as ResumeRoles from '@repo/jobs/contract/resume-roles';
import type { ResumeContactItem } from '@repo/jobs/contract/resume-roles';
import * as ResumeSkills from '@repo/jobs/contract/resume-skills';
import type { ResumeSkill } from '@repo/jobs/contract/resume-skills';
import type { Profile } from '@repo/profile/contract/profile';

type Line = Resume['lines'][number];

/**
 * The resume as one structure, which the screen, the plain text, the PDF and
 * the DOCX all read: the header from the profile, then Summary, Experience,
 * Projects, Education, Certifications and Skills, each under its standard
 * heading, since parsers look
 * for consistent headings (Greenhouse's unsuccessful-resume-parse page). Every
 * title, employer, place, school, certification and date comes from a row of
 * the bank, never from the model. A side role is the owner's own project,
 * never an employer, so it goes under Projects, not Experience.
 */

/** One line of the resume, with its index in the record, which an edit names. */
export type ResumeEntry = { readonly index: number; readonly line: Line };
/** The bullets of one job, in the order the resume holds them. A job with none is a work-history row. */
type ResumeRole = { readonly role: Role; readonly entries: ReadonlyArray<ResumeEntry> };
/**
 * The bullets of one entry under Projects: a side role, by its name, with
 * the owner's part, its link and its dates as `detail`; or a project of no
 * employer, by its name. `key` is the ID of the role or the project.
 */
type ResumeProject = {
  readonly key: string;
  readonly name: string;
  readonly part: string;
  readonly url: string;
  readonly href?: string;
  readonly dates: string;
  readonly detail: string;
  readonly entries: ReadonlyArray<ResumeEntry>;
};
export type ResumeSections = {
  readonly summary: ReadonlyArray<ResumeEntry>;
  readonly roles: ReadonlyArray<ResumeRole>;
  readonly projects: ReadonlyArray<ResumeProject>;
};

/** The bank and the profile, as the resume reads them. */
export type ResumeSources = {
  readonly tree: BankTree;
  readonly technologies: ReadonlyArray<ProjectTechnology>;
  readonly profile:
    | Pick<
        Profile,
        'name' | 'email' | 'phone' | 'place' | 'links' | 'headline' | 'pitch' | 'howIWork'
      >
    | undefined;
  /** The schools and certifications appropriate to this resume. */
  readonly credentials: Credentials;
};

/** The check of `resume-grounding.ts`, built from the screen's records. */
export function groundingFrom({ tree, technologies, profile, credentials }: ResumeSources) {
  const nodes = Tree.projectsIn(tree);
  return ResumeGrounding.groundingOf({
    roles: tree.roles.map((node) => node.role),
    projects: nodes.map((node) => node.project),
    facts: nodes.flatMap((node) => node.facts),
    technologies,
    profile: {
      headline: profile?.headline ?? '',
      pitch: profile?.pitch ?? '',
      ...(profile?.howIWork?.trim() ? { howIWork: profile.howIWork.trim() } : {}),
    },
    education: credentials.education,
    certifications: credentials.certifications,
  });
}

/** The second line of a side role under Projects: the owner's part, its link
 * and its dates, such as "Creator | basketball.app | Mar 2024 – Present". It
 * names no employer, since there is none.
 */
function sideDetail(role: Role): string {
  return [role.title.trim(), ResumeRoles.shortUrl(role.website ?? ''), ResumeRoles.datesOf(role)]
    .filter(Boolean)
    .join(' | ');
}

/** Whether the owner marked a role to stay off the resume, with its bullets. */
const isOmittedRole = (role: Role) => role.resumeRole === 'omit';

/** Whether a role names anything, so a row with no bullet still says something. */
const isNamed = (role: Role) =>
  [role.employer, role.title, role.standardTitle ?? '', role.legalName ?? ''].some(
    (value) => value.trim() !== '',
  );

/** A month that sorts after every real one: a role with no end yet. */
const latestMonth = '9999-12';

/** Whether two bank date ranges overlap on at least one month. */
function rolesOverlap(a: Role, b: Role): boolean {
  if ((!a.start && !a.end) || (!b.start && !b.end)) {
    return false;
  }
  const aStart = a.start || a.end;
  const bStart = b.start || b.end;
  const aEnd = a.end || latestMonth;
  const bEnd = b.end || latestMonth;
  return aEnd >= bStart && bEnd >= aStart;
}

/**
 * Orders experience roles newest first, placing a concurrent venture directly
 * after an overlapping primary (or active non-concurrent) role that ends in
 * the same month (including when both are current), while never pulling an
 * active role below an ended past job.
 */
function orderExperienceRoles(roles: ReadonlyArray<ResumeRole>): ReadonlyArray<ResumeRole> {
  const keys = roles.map((entry) => {
    const { role } = entry;
    const ownEnd = role.end || latestMonth;
    if (role.resumeRole !== 'concurrent') {
      return { entry, end: ownEnd, rank: 0 };
    }
    let anchor = '';
    for (const { role: other } of roles) {
      const anchorsConcurrent =
        other.resumeRole === 'primary' || (!other.end && other.resumeRole !== 'concurrent');
      if (other.id !== role.id && anchorsConcurrent && rolesOverlap(role, other)) {
        const candidate = other.end || latestMonth;
        if (candidate > anchor) {
          anchor = candidate;
        }
      }
    }
    if (anchor !== ownEnd) {
      return { entry, end: ownEnd, rank: 0 };
    }
    return { entry, end: anchor, rank: 1 };
  });
  return keys
    .toSorted(
      (a, b) =>
        b.end.localeCompare(a.end) ||
        a.rank - b.rank ||
        Tree.newestFirst(a.entry.role, b.entry.role),
    )
    .map(({ entry }) => entry);
}

/**
 * The lines that the current bank still supports, in place: Summary lines
 * first, then each bullet under the role of the first fact it names, in the
 * bank's order of roles. The jobs go under Experience. Projects holds the
 * side roles, then the projects of no employer. `groundedLine` drops a line
 * that cites a job and a side project together, so no bullet with a side
 * project's fact ever lands under Experience. Learning lines
 * from an older resume are left out, and so are lines whose check has not
 * ended. A line that quotes a stats fact shows the fact's current text
 * (`currentLine`).
 *
 * Experience keeps the whole work history: each job, newest first (with an
 * overlapping concurrent venture directly after its primary role), even one
 * with no bullet, which shows as its title and detail alone, so the timeline
 * has no gap. A job the owner marked `omit` stays off, with its bullets, and
 * so does a blank one with no bullet. A resume with no bullet at all lists
 * no job, so an unwritten resume shows no hollow Experience.
 */
export function resumeSections(lines: ReadonlyArray<Line>, sources: ResumeSources): ResumeSections {
  const grounding = groundingFrom(sources);
  const nodeOf = new Map(
    Tree.projectsIn(sources.tree).flatMap((node) =>
      node.facts.map((fact) => [fact.id, node.project] as const),
    ),
  );
  const omitted = new Set(
    sources.tree.roles.filter(({ role }) => isOmittedRole(role)).map(({ role }) => role.id),
  );
  const summary: ResumeEntry[] = [];
  const byParent = new Map<string, ResumeEntry[]>();
  for (const [index, stored] of lines.entries()) {
    if (stored.part === 'Learning' || !ResumeGrounding.groundedLine(stored, grounding)) {
      continue;
    }
    const line = ResumeGrounding.currentLine(stored, grounding);
    if (line.factIds.some((id) => omitted.has(nodeOf.get(id)?.roleId ?? ''))) {
      continue;
    }
    if (line.part === 'Summary') {
      summary.push({ index, line });
      continue;
    }
    const project = nodeOf.get(line.factIds[0] ?? '');
    if (project) {
      const parent = project.roleId || `project:${project.id}`;
      byParent.set(parent, [...(byParent.get(parent) ?? []), { index, line }]);
    }
  }
  const withEntries = ({ role }: { readonly role: Role }) => {
    const entries = byParent.get(role.id);
    return entries ? [{ role, entries }] : [];
  };
  const anyBullet = byParent.size > 0;
  const timeline = ({ role }: { readonly role: Role }) => {
    const entries = byParent.get(role.id) ?? [];
    return entries.length > 0 || isNamed(role) ? [{ role, entries }] : [];
  };
  return {
    summary,
    roles: anyBullet
      ? orderExperienceRoles(
          sources.tree.roles
            .filter(({ role }) => !RoleKind.isSideRole(role) && !isOmittedRole(role))
            .flatMap(timeline),
        )
      : [],
    projects: [
      ...sources.tree.roles
        .filter(({ role }) => RoleKind.isSideRole(role) && !isOmittedRole(role))
        .flatMap(withEntries)
        .map(({ role, entries }) => {
          const url = ResumeRoles.shortUrl(role.website ?? '');
          const href = ResumeRoles.webHref(role.website ?? '');
          return {
            key: role.id,
            name: role.employer.trim() || 'Untitled project',
            part: role.title.trim(),
            url,
            ...(href ? { href } : {}),
            dates: ResumeRoles.datesOf(role),
            detail: sideDetail(role),
            entries,
          };
        }),
      ...sources.tree.outside.flatMap(({ project }) => {
        const entries = byParent.get(`project:${project.id}`);
        return entries
          ? [
              {
                key: project.id,
                name: project.name.trim() || 'Untitled project',
                part: '',
                url: '',
                dates: '',
                detail: '',
                entries,
              },
            ]
          : [];
      }),
    ],
  };
}

/** The resume as the exports write it: plain strings in reading order. */
export type ResumeDocument = {
  readonly name: string;
  readonly contact: ReadonlyArray<string>;
  readonly contactItems?: ReadonlyArray<ResumeContactItem>;
  readonly summary: ReadonlyArray<string>;
  readonly experience: ReadonlyArray<{
    readonly title: string;
    readonly employer?: string;
    readonly location?: string;
    readonly dates?: string;
    readonly detail: string;
    readonly bullets: ReadonlyArray<string>;
  }>;
  readonly projects: ReadonlyArray<{
    readonly name: string;
    readonly part?: string;
    readonly url?: string;
    readonly href?: string;
    readonly dates?: string;
    readonly detail: string;
    readonly bullets: ReadonlyArray<string>;
  }>;
  readonly education: ReadonlyArray<{
    readonly school: string;
    readonly degree?: string;
    readonly dates?: string;
    readonly detail: string;
  }>;
  readonly certifications: ReadonlyArray<string>;
  readonly certificationItems?: ReadonlyArray<{
    readonly name: string;
    readonly issuer: string;
    readonly year: string;
  }>;
  readonly skills: ReadonlyArray<SkillGroup>;
};

/** A month as it sorts, the latest first: no end means now. */
const sortEnd = (end: string) => end || '9999-12';

/**
 * The schools of the resume, the latest end first: the school, then the
 * degree, the field of study and honors, and the dates. A school with no
 * name and no degree is left out.
 */
function educationOf(education: ReadonlyArray<Education>): ResumeDocument['education'] {
  return education
    .filter((school) => school.school.trim() !== '' || school.degree.trim() !== '')
    .toSorted((a, b) => sortEnd(b.end).localeCompare(sortEnd(a.end)))
    .map((school) => {
      const degree = [school.degree, school.field, school.honors]
        .map((value) => value.trim())
        .filter(Boolean)
        .join(', ');
      const dates = ResumeRoles.datesOf(school);
      return {
        school: school.school.trim() || school.degree.trim(),
        degree,
        dates,
        detail: [degree, dates].filter(Boolean).join(' | '),
      };
    });
}

/** The certifications of the resume, the latest year first, as structured fields. */
function certificationItemsOf(
  certifications: ReadonlyArray<Certification>,
): NonNullable<ResumeDocument['certificationItems']> {
  return certifications
    .filter((item) => item.name.trim() !== '')
    .toSorted((a, b) => b.year.localeCompare(a.year))
    .map((item) => ({
      name: item.name.trim(),
      issuer: item.issuer.trim(),
      year: item.year.trim(),
    }));
}

/** The certifications of the resume, the latest year first, each as "Name | Issuer | Year". */
function certificationsOf(
  items: NonNullable<ResumeDocument['certificationItems']>,
): ResumeDocument['certifications'] {
  return items.map((item) => [item.name, item.issuer, item.year].filter(Boolean).join(' | '));
}

const bullets = (entries: ReadonlyArray<ResumeEntry>) => entries.map(({ line }) => line.text);

/** Joins summary lines into one continuous line with no line breaks. */
function singleLineSummary(lines: ReadonlyArray<string>): ReadonlyArray<string> {
  const joined = lines
    .map((line) => line.replaceAll(/\s+/gu, ' ').trim())
    .filter(Boolean)
    .join(' ');
  return joined ? [joined] : [];
}

/** The resume as the exports write it, from the sections that the screen shows. */
export function resumeDocumentOf(
  profile: Parameters<typeof ResumeRoles.headerOf>[0],
  sections: ResumeSections,
  skills: ReadonlyArray<ResumeSkill>,
  credentials: Credentials,
): ResumeDocument {
  const certificationItems = certificationItemsOf(credentials.certifications);
  return {
    ...ResumeRoles.headerOf(profile),
    summary: singleLineSummary(bullets(sections.summary)),
    experience: sections.roles.map(({ role, entries }) => ({
      title: ResumeRoles.roleTitle(role),
      employer: ResumeRoles.employerOf(role),
      location: (role.location ?? '').trim(),
      dates: ResumeRoles.datesOf(role),
      detail: ResumeRoles.roleDetail(role),
      bullets: bullets(entries),
    })),
    projects: sections.projects.map(({ name, part, url, href, dates, detail, entries }) => ({
      name,
      part,
      url,
      ...(href ? { href } : {}),
      dates,
      detail,
      bullets: bullets(entries),
    })),
    education: educationOf(credentials.education),
    certifications: certificationsOf(certificationItems),
    certificationItems,
    skills: ResumeSkills.skillGroupsOf(skills),
  };
}

/** The plain text that Copy and Share export: the same sections as the PDF and the DOCX. */
export function resumeText(document: ResumeDocument): string {
  const blocks = [[document.name, document.contact.join(' | ')].filter(Boolean).join('\n')];
  const section = (heading: string, lines: ReadonlyArray<string>) => {
    if (lines.length > 0) {
      blocks.push([heading.toUpperCase(), ...lines].join('\n'));
    }
  };
  section(ResumeFormat.resumeHeadings.summary, singleLineSummary(document.summary));
  section(
    ResumeFormat.resumeHeadings.experience,
    document.experience.flatMap((role, at) => [
      ...(at > 0 ? [''] : []),
      role.title,
      ...(role.detail ? [role.detail] : []),
      ...role.bullets.map((bullet) => `• ${bullet}`),
    ]),
  );
  section(
    ResumeFormat.resumeHeadings.projects,
    document.projects.flatMap((project, at) => [
      ...(at > 0 ? [''] : []),
      project.name,
      ...(project.detail ? [project.detail] : []),
      ...project.bullets.map((bullet) => `• ${bullet}`),
    ]),
  );
  section(
    ResumeFormat.resumeHeadings.education,
    document.education.flatMap((school, at) => [
      ...(at > 0 ? [''] : []),
      school.school,
      ...(school.detail ? [school.detail] : []),
    ]),
  );
  section(ResumeFormat.resumeHeadings.certifications, document.certifications);
  section(ResumeFormat.resumeHeadings.skills, document.skills.map(ResumeFormat.skillLine));
  return blocks.filter(Boolean).join('\n\n');
}
