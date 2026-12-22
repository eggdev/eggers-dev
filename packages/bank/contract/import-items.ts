import * as Checks from '@repo/bank/contract/checks';
import type {
  Checked,
  CheckedProject,
  ImportCertification,
  ImportEducation,
  ImportFact,
  ImportProject,
  ImportRole,
  ImportTechnology,
} from '@repo/bank/contract/import';
import * as ImportReader from '@repo/bank/contract/import-reader';
import * as Limits from '@repo/bank/contract/limits';
import * as RoleKind from '@repo/bank/contract/role-kind';
import * as Technologies from '@repo/bank/contract/technologies';

/*
 * The checks of each item of a bank-import block, with the bank's own
 * limits and checks. `readImport` in `import.ts` reads the block and calls
 * them. Each check gives the item as the bank stores it, and its problems.
 */

/** A fact for the bank, or one that waits for the owner's answer to its question. */
export const importTiers = ['bank', 'bank+question'] as const;
export type ImportTier = (typeof importTiers)[number];

/** The problem of a month that is not `YYYY-MM` or empty, with what to write instead. */
function monthCheck(value: string, label: string, instead: string): string | undefined {
  if (value === '') {
    return undefined;
  }
  const parts = Checks.partsOf(value);
  if (!parts) {
    return `The ${label} is "${value}". ${instead}`;
  }
  return parts.year < Checks.yearRange.first || parts.year > Checks.yearRange.last
    ? `The ${label} is "${value}". Choose a year from ${Checks.yearRange.first} to ${Checks.yearRange.last}.`
    : undefined;
}

/** Checks two months and their order: the end may not come before the start. */
function datesCheck(
  problems: string[],
  dates: { readonly start: string; readonly end: string },
  instead: { readonly start: string; readonly end: string },
) {
  const start = monthCheck(dates.start, 'start', instead.start);
  const end = monthCheck(dates.end, 'end', instead.end);
  for (const problem of [start, end]) {
    if (problem) {
      problems.push(problem);
    }
  }
  const order = start || end ? undefined : Checks.datesProblem(dates);
  if (order) {
    problems.push(order);
  }
}

/** The item of a list entry that is not an object, which holds only its problem. */
function notAnObject<T>(empty: T, what: string): Checked<T> {
  return { value: empty, problems: [`This ${what} is not an object in { }.`] };
}

const roleInstead = {
  start: 'Put in the month you started, as YYYY-MM, such as 2021-03.',
  end: 'Put in the month you left, as YYYY-MM, or leave it empty if you still work there.',
};

const sideInstead = {
  start: 'Put in the month the side project started, as YYYY-MM, such as 2021-03.',
  end: 'Put in the month it ended, as YYYY-MM, or leave it empty if you still work on it.',
};

const emptyRole: ImportRole = {
  kind: 'job',
  employer: '',
  legalName: '',
  website: '',
  title: '',
  standardTitle: '',
  location: '',
  start: '',
  end: '',
  private: false,
};

/**
 * Reads and checks the role of a block. A side role checks the same fields
 * as a job: its name is in `employer`, and its legal name, standard title
 * and location may stay empty, as for any role.
 */
export function checkRole(input: unknown): Checked<ImportRole> {
  if (!ImportReader.isFields(input)) {
    return notAnObject(emptyRole, 'role');
  }
  const read = ImportReader.reader(input);
  const imported = RoleKind.importedKindOf(input['kind']);
  const kind = typeof imported === 'string' ? imported : 'job';
  if (typeof imported !== 'string') {
    read.problems.push(imported.problem);
  }
  const side = kind === 'side';
  const typedWebsite = read.text('website');
  const role = {
    kind,
    employer: read.text('employer'),
    legalName: read.text('legalName'),
    title: read.text('title'),
    standardTitle: read.text('standardTitle'),
    location: read.text('location'),
    start: read.text('start'),
    end: read.text('end'),
    private: read.flag('private'),
  };
  read.needs(role.employer, side ? 'Write the name of the side project.' : 'Write the employer.');
  read.max('employer', role.employer, Limits.bankLimits.employer);
  read.max('legal name', role.legalName, Limits.bankLimits.employer);
  read.max('title', role.title, Limits.bankLimits.title);
  read.max('standard title', role.standardTitle, Limits.bankLimits.title);
  read.max('location', role.location, Limits.bankLimits.location);
  read.max('website', typedWebsite, Limits.bankLimits.website);
  const website = Checks.roleWebsiteOf(typedWebsite, kind);
  if (website === undefined) {
    read.problems.push(Checks.notAWebsiteFor(kind));
  } else if (
    website.length > Limits.bankLimits.website &&
    typedWebsite.length <= Limits.bankLimits.website
  ) {
    read.problems.push(
      `The website has ${website.length} characters with https:// before it. It takes at most ${Limits.bankLimits.website}.`,
    );
  }
  datesCheck(read.problems, role, side ? sideInstead : roleInstead);
  return {
    value: { ...role, website: website ?? '' },
    problems: read.problems,
  };
}

/** Reads and checks the technologies of a project. A key listed twice keeps its first one. */
function checkTechnologies(
  items: ReadonlyArray<unknown>,
): ReadonlyArray<Checked<ImportTechnology>> {
  const seen = new Set<string>();
  return items.map((item) => {
    if (typeof item !== 'string') {
      return {
        value: { name: '', key: '' },
        problems: ['This technology is not text.'],
      };
    }
    const technology =
      item.length > Limits.bankLimits.technology ? undefined : Technologies.technologyOf(item);
    if (!technology) {
      return {
        value: { name: item, key: '' },
        problems: [
          item.length > Limits.bankLimits.technology
            ? `This technology has ${item.length} characters. It takes at most ${Limits.bankLimits.technology}.`
            : 'This technology has no name. Write it, such as PostgreSQL.',
        ],
      };
    }
    const value = { name: technology.name, key: technology.key };
    if (seen.has(technology.key)) {
      return {
        value,
        problems: [`${technology.name} is in this project twice.`],
      };
    }
    seen.add(technology.key);
    return { value, problems: [] };
  });
}

const emptyFact: ImportFact = {
  text: '',
  private: false,
  tier: 'bank',
  question: '',
};

/** Reads and checks one fact. A fact with no tier is for the bank. */
function checkFact(input: unknown): Checked<ImportFact> {
  if (!ImportReader.isFields(input)) {
    return notAnObject(emptyFact, 'fact');
  }
  const read = ImportReader.reader(input);
  const text = read.text('text');
  const typedTier = read.text('tier');
  const tier = importTiers.find((known) => known === (typedTier || 'bank'));
  if (!tier) {
    read.problems.push(`The tier is "${typedTier}". Write "bank" or "bank+question".`);
  }
  read.needs(text, 'This fact has no text.');
  read.max('fact', text, Limits.bankLimits.fact);
  return {
    value: {
      text,
      private: read.flag('private'),
      tier: tier ?? 'bank',
      question: read.text('question'),
    },
    problems: read.problems,
  };
}

const emptyProject: ImportProject = {
  name: '',
  context: '',
  action: '',
  result: '',
  learning: '',
  teamSize: '',
  partners: '',
  reach: '',
  private: false,
};

/** Reads and checks one project, with its technologies and facts. */
export function checkProject(input: unknown): CheckedProject {
  if (!ImportReader.isFields(input)) {
    return {
      ...notAnObject(emptyProject, 'project'),
      technologies: [],
      facts: [],
    };
  }
  const read = ImportReader.reader(input);
  const project = {
    name: read.text('name'),
    context: read.text('context'),
    action: read.text('action'),
    result: read.text('result'),
    learning: read.text('learning'),
    teamSize: read.text('teamSize'),
    partners: read.text('partners'),
    reach: read.text('reach'),
    private: read.flag('private'),
  };
  read.needs(project.name, 'Give the project a name.');
  read.max('name', project.name, Limits.bankLimits.name);
  for (const part of ['context', 'action', 'result', 'learning'] as const) {
    read.max(part, project[part], Limits.bankLimits.part);
  }
  read.max('team size', project.teamSize, Limits.bankLimits.scope);
  read.max('partners', project.partners, Limits.bankLimits.scope);
  read.max('reach', project.reach, Limits.bankLimits.scope);
  const technologies = checkTechnologies(read.list('technologies'));
  const facts = read.list('facts').map(checkFact);
  return { value: project, problems: read.problems, technologies, facts };
}

const schoolInstead = {
  start: 'Put in the month it started, as YYYY-MM, or leave it empty.',
  end: 'Put in the month it ended, as YYYY-MM, or leave it empty.',
};

const emptyEducation: ImportEducation = {
  school: '',
  degree: '',
  field: '',
  start: '',
  end: '',
  honors: '',
  private: false,
};

/** Reads and checks one school. */
export function checkEducation(input: unknown): Checked<ImportEducation> {
  if (!ImportReader.isFields(input)) {
    return notAnObject(emptyEducation, 'school');
  }
  const read = ImportReader.reader(input);
  const school = {
    school: read.text('school'),
    degree: read.text('degree'),
    field: read.text('field'),
    start: read.text('start'),
    end: read.text('end'),
    honors: read.text('honors'),
    private: read.flag('private'),
  };
  read.needs(school.school, 'Write the school.');
  read.max('school', school.school, Limits.bankLimits.school);
  read.max('degree', school.degree, Limits.bankLimits.degree);
  read.max('field', school.field, Limits.bankLimits.degree);
  read.max('honors', school.honors, Limits.bankLimits.honors);
  datesCheck(read.problems, school, schoolInstead);
  return { value: school, problems: read.problems };
}

const emptyCertification: ImportCertification = {
  name: '',
  issuer: '',
  year: '',
  expires: '',
  link: '',
  private: false,
};

/** Reads and checks one certification. */
export function checkCertification(input: unknown): Checked<ImportCertification> {
  if (!ImportReader.isFields(input)) {
    return notAnObject(emptyCertification, 'certification');
  }
  const read = ImportReader.reader(input);
  const typedLink = read.text('link');
  const certification = {
    name: read.text('name'),
    issuer: read.text('issuer'),
    year: read.text('year'),
    expires: read.text('expires'),
    private: read.flag('private'),
  };
  read.needs(certification.name, 'Write the name of the certification.');
  read.max('name', certification.name, Limits.bankLimits.certification);
  read.max('issuer', certification.issuer, Limits.bankLimits.issuer);
  read.max('link', typedLink, Limits.bankLimits.website);
  const year = Checks.yearProblem(certification.year);
  if (year) {
    read.problems.push(year);
  }
  const expires = monthCheck(
    certification.expires,
    'expiry',
    'Put in the month it expires, as YYYY-MM, or leave it empty if it does not expire.',
  );
  if (expires) {
    read.problems.push(expires);
  }
  const link = Checks.linkOf(typedLink);
  if (link === undefined) {
    read.problems.push(Checks.notALink);
  } else if (
    link.length > Limits.bankLimits.website &&
    typedLink.length <= Limits.bankLimits.website
  ) {
    read.problems.push(
      `The link has ${link.length} characters with https:// before it. It takes at most ${Limits.bankLimits.website}.`,
    );
  }
  return {
    value: { ...certification, link: link ?? '' },
    problems: read.problems,
  };
}
