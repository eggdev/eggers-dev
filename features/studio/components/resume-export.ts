import type { ProjectTechnology, Role } from '@repo/bank/contract/bank';
import type { Certification, Education } from '@repo/bank/contract/credentials';
import type { Credentials } from '@repo/bank/contract/public';
import { isSideRole } from '@repo/bank/contract/role-kind';
import { technologiesOf } from '@repo/bank/contract/technology-rollup';
import { projectsIn } from '@repo/bank/contract/tree';
import type { BankTree } from '@repo/bank/contract/tree';
import type { Resume } from '@repo/jobs/contract/resume';
import { currentLine, groundedLine, groundingOf } from '@repo/jobs/contract/resume-grounding';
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
/** The bullets of one job, in the order the resume holds them. */
type ResumeRole = { readonly role: Role; readonly entries: ReadonlyArray<ResumeEntry> };
/**
 * The bullets of one entry under Projects: a side role, by its name, with
 * the owner's part, its link and its dates as `detail`; or a project of no
 * employer, by its name. `key` is the ID of the role or the project.
 */
type ResumeProject = {
  readonly key: string;
  readonly name: string;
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
  readonly profile: Profile | undefined;
  /** The schools and certifications, private ones too: only the owner sends a resume. */
  readonly credentials: Credentials;
};

/** The check of `resume-grounding.ts`, built from the screen's records. */
export function groundingFrom({ tree, technologies, profile, credentials }: ResumeSources) {
  const nodes = projectsIn(tree);
  return groundingOf({
    roles: tree.roles.map((node) => node.role),
    projects: nodes.map((node) => node.project),
    facts: nodes.flatMap((node) => node.facts),
    technologies,
    profile: { headline: profile?.headline ?? '', pitch: profile?.pitch ?? '' },
    education: credentials.education,
    certifications: credentials.certifications,
  });
}

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A bank month such as 2021-03 as "Mar 2021". Any other text stays as it is. */
function monthLabel(value: string): string {
  const [, year, month] = /^(\d{4})-(\d{2})$/u.exec(value) ?? [];
  const name = months[Number(month) - 1];
  return year && name ? `${name} ${year}` : value;
}

/** Dates as "Mar 2021 – Jun 2024", or "Mar 2021 – Present" with no end, or "Jun 2018" with only an end. */
function datesOf(dates: { readonly start: string; readonly end: string }): string {
  if (!dates.start) {
    return dates.end ? monthLabel(dates.end) : '';
  }
  return `${monthLabel(dates.start)} – ${dates.end ? monthLabel(dates.end) : 'Present'}`;
}

/** A web address without its scheme and `www.`, as a resume prints it. */
const shortUrl = (url: string) =>
  url
    .trim()
    .replace(/^https?:\/\//u, '')
    .replace(/^www\./u, '');

/**
 * The second line of a side role under Projects: the owner's part, its link
 * and its dates, such as "Creator | basketball.app | Mar 2024 – Present". It
 * names no employer, since there is none.
 */
function sideDetail(role: Role): string {
  return [role.title.trim(), shortUrl(role.website ?? ''), datesOf(role)]
    .filter(Boolean)
    .join(' | ');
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
 */
export function resumeSections(lines: ReadonlyArray<Line>, sources: ResumeSources): ResumeSections {
  const grounding = groundingFrom(sources);
  const nodeOf = new Map(
    projectsIn(sources.tree).flatMap((node) =>
      node.facts.map((fact) => [fact.id, node.project] as const),
    ),
  );
  const summary: Array<ResumeEntry> = [];
  const byParent = new Map<string, Array<ResumeEntry>>();
  for (const [index, stored] of lines.entries()) {
    if (stored.part === 'Learning' || !groundedLine(stored, grounding)) {
      continue;
    }
    const line = currentLine(stored, grounding);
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
  return {
    summary,
    roles: sources.tree.roles.filter(({ role }) => !isSideRole(role)).flatMap(withEntries),
    projects: [
      ...sources.tree.roles
        .filter(({ role }) => isSideRole(role))
        .flatMap(withEntries)
        .map(({ role, entries }) => ({
          key: role.id,
          name: role.employer.trim() || 'Untitled project',
          detail: sideDetail(role),
          entries,
        })),
      ...sources.tree.outside.flatMap(({ project }) => {
        const entries = byParent.get(`project:${project.id}`);
        return entries
          ? [
              {
                key: project.id,
                name: project.name.trim() || 'Untitled project',
                detail: '',
                entries,
              },
            ]
          : [];
      }),
    ],
  };
}

/** The name and the contact details from the profile: email, phone, place, then each link. */
export function headerOf(profile: Profile | undefined) {
  const contact = [
    profile?.email ?? '',
    profile?.phone ?? '',
    profile?.place ?? '',
    ...(profile?.links.map((link) => shortUrl(link.url)) ?? []),
  ]
    .map((value) => value.trim())
    .filter(Boolean);
  return { name: profile?.name.trim() ?? '', contact };
}

/**
 * The skills of the resume: the confirmed technologies of the projects
 * behind its bullets, the posting's ones first in its order, then the most
 * used. A technology of a project with no bullet stays off, so each skill has
 * evidence in the experience, which Workday needs since it never parses a
 * Skills section (Workday's resume parsing concept page).
 */
export function skillsOf(
  sections: ResumeSections,
  sources: ResumeSources,
  postingKeys: ReadonlyArray<string>,
): ReadonlyArray<{ readonly key: string; readonly name: string }> {
  const nodes = projectsIn(sources.tree);
  const factProject = new Map(
    nodes.flatMap((node) => node.facts.map((fact) => [fact.id, node.project.id] as const)),
  );
  const shown = new Set(
    [...sections.roles, ...sections.projects]
      .flatMap((section) => section.entries)
      .flatMap((entry) => entry.line.factIds.map((id) => factProject.get(id) ?? '')),
  );
  const uses = technologiesOf(
    nodes.map((node) => node.project).filter((project) => shown.has(project.id)),
    sources.tree.roles.map((node) => node.role),
    sources.technologies,
  );
  const rank = (key: string) => {
    const at = postingKeys.indexOf(key);
    return at === -1 ? postingKeys.length : at;
  };
  return uses
    .map((use, position) => ({ use, position }))
    .toSorted((a, b) => rank(a.use.key) - rank(b.use.key) || a.position - b.position)
    .map(({ use }) => ({ key: use.key, name: use.name }));
}

/** The resume as the exports write it: plain strings in reading order. */
export type ResumeDocument = {
  readonly name: string;
  readonly contact: ReadonlyArray<string>;
  readonly summary: ReadonlyArray<string>;
  readonly experience: ReadonlyArray<{
    readonly title: string;
    readonly detail: string;
    readonly bullets: ReadonlyArray<string>;
  }>;
  readonly projects: ReadonlyArray<{
    readonly name: string;
    readonly detail: string;
    readonly bullets: ReadonlyArray<string>;
  }>;
  readonly education: ReadonlyArray<{ readonly school: string; readonly detail: string }>;
  readonly certifications: ReadonlyArray<string>;
  readonly skills: ReadonlyArray<string>;
};

/**
 * The title of a role on a resume: the industry-standard title, which
 * Microsoft's parser matches on (its transparency page), with the employer's
 * own title after it where the two differ, such as "Senior Software Engineer
 * (Member of Technical Staff)". A role with no standard title shows its own.
 */
export function roleTitle(role: Role): string {
  const own = role.title.trim();
  const standard = (role.standardTitle ?? '').trim();
  if (!standard) {
    return own || 'Untitled role';
  }
  return own && own.toLowerCase() !== standard.toLowerCase() ? `${standard} (${own})` : standard;
}

/** The second line of a role: the employer's legal name, or the employer, then the place and the dates. */
export function roleDetail(role: Role): string {
  return [
    (role.legalName ?? '').trim() || role.employer.trim(),
    (role.location ?? '').trim(),
    datesOf(role),
  ]
    .filter(Boolean)
    .join(' | ');
}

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
    .map((school) => ({
      school: school.school.trim() || school.degree.trim(),
      detail: [
        [school.degree, school.field, school.honors]
          .map((value) => value.trim())
          .filter(Boolean)
          .join(', '),
        datesOf(school),
      ]
        .filter(Boolean)
        .join(' | '),
    }));
}

/** The certifications of the resume, the latest year first, each as "Name | Issuer | Year". */
function certificationsOf(
  certifications: ReadonlyArray<Certification>,
): ResumeDocument['certifications'] {
  return certifications
    .filter((item) => item.name.trim() !== '')
    .toSorted((a, b) => b.year.localeCompare(a.year))
    .map((item) =>
      [item.name, item.issuer, item.year]
        .map((value) => value.trim())
        .filter(Boolean)
        .join(' | '),
    );
}

const bullets = (entries: ReadonlyArray<ResumeEntry>) => entries.map(({ line }) => line.text);

/** The resume as the exports write it, from the sections that the screen shows. */
export function resumeDocumentOf(
  profile: Profile | undefined,
  sections: ResumeSections,
  skills: ReadonlyArray<{ readonly name: string }>,
  credentials: Credentials,
): ResumeDocument {
  return {
    ...headerOf(profile),
    summary: bullets(sections.summary),
    experience: sections.roles.map(({ role, entries }) => ({
      title: roleTitle(role),
      detail: roleDetail(role),
      bullets: bullets(entries),
    })),
    projects: sections.projects.map(({ name, detail, entries }) => ({
      name,
      detail,
      bullets: bullets(entries),
    })),
    education: educationOf(credentials.education),
    certifications: certificationsOf(credentials.certifications),
    skills: skills.map((skill) => skill.name),
  };
}

/** The headings of the resume, in their order. Each export writes the same words. */
export const resumeHeadings = {
  summary: 'Summary',
  experience: 'Experience',
  projects: 'Projects',
  education: 'Education',
  certifications: 'Certifications',
  skills: 'Skills',
} as const;

/** The plain text that Copy and Share export: the same sections as the PDF and the DOCX. */
export function resumeText(document: ResumeDocument): string {
  const blocks = [[document.name, document.contact.join(' | ')].filter(Boolean).join('\n')];
  const section = (heading: string, lines: ReadonlyArray<string>) => {
    if (lines.length > 0) {
      blocks.push([heading.toUpperCase(), ...lines].join('\n'));
    }
  };
  section(resumeHeadings.summary, document.summary);
  section(
    resumeHeadings.experience,
    document.experience.flatMap((role, at) => [
      ...(at > 0 ? [''] : []),
      role.title,
      ...(role.detail ? [role.detail] : []),
      ...role.bullets.map((bullet) => `• ${bullet}`),
    ]),
  );
  section(
    resumeHeadings.projects,
    document.projects.flatMap((project, at) => [
      ...(at > 0 ? [''] : []),
      project.name,
      ...(project.detail ? [project.detail] : []),
      ...project.bullets.map((bullet) => `• ${bullet}`),
    ]),
  );
  section(
    resumeHeadings.education,
    document.education.flatMap((school, at) => [
      ...(at > 0 ? [''] : []),
      school.school,
      ...(school.detail ? [school.detail] : []),
    ]),
  );
  section(resumeHeadings.certifications, document.certifications);
  section(resumeHeadings.skills, document.skills.length > 0 ? [document.skills.join(', ')] : []);
  return blocks.filter(Boolean).join('\n\n');
}

/** A part of a file name: its letters and digits, words joined by "-". */
const namePart = (value: string) =>
  value
    .normalize('NFKD')
    .replaceAll(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .split(/[\s-]+/u)
    .filter(Boolean)
    .join('-');

/** The file name of an export, such as `Ada-Lovelace-Resume-Fernwick-Maps.pdf`. */
export function resumeFileName(name: string, company: string, extension: 'pdf' | 'docx') {
  return `${[namePart(name), 'Resume', namePart(company)].filter(Boolean).join('-')}.${extension}`;
}
