import * as Public from '@repo/bank/contract/public';
import type { BankRecords } from '@repo/bank/contract/public';
import * as RoleKind from '@repo/bank/contract/role-kind';
import * as Tree from '@repo/bank/contract/tree';
import * as Linkedin from '@repo/jobs/contract/linkedin';
import * as ResumeCareer from '@repo/jobs/contract/resume-career';
import * as ResumeClaims from '@repo/jobs/contract/resume-claims';
import * as Manifest from '@repo/sync/contract/manifest';

type ProfileLines = { readonly headline: string; readonly pitch: string };
type Section = 'headline' | 'about' | 'entry';

export function linkedInBankOf(records: BankRecords): BankRecords {
  const bank = Public.publicBankRecordsOf(records);
  return {
    ...bank,
    technologies: bank.technologies.filter(
      (chip) => chip.status === 'confirmed' && !('private' in chip && chip.private),
    ),
  };
}

export const linkedInProfileOf = (profile: ProfileLines | null | undefined): ProfileLines => ({
  headline: profile?.headline.trim() ?? '',
  pitch: profile?.pitch.trim() ?? '',
});

/** Canonical snapshot, including credentials and refreshed stats. A job compares it at commit. */
export function versionOf(bank: BankRecords, profile: ProfileLines) {
  return JSON.stringify([
    profile.headline,
    profile.pitch,
    ...[
      bank.roles,
      bank.projects,
      bank.facts,
      bank.technologies,
      bank.education,
      bank.certifications,
    ].map((rows) =>
      rows
        .toSorted((a, b) => a.id.localeCompare(b.id))
        .map((row) =>
          Object.entries(row)
            .filter(([, value]) => value !== undefined)
            .toSorted(([a], [b]) => a.localeCompare(b)),
        ),
    ),
  ]);
}

/** Which public rows were visible when the copy was written. Additions leave existing copy usable. */
const sourceIdsOf = (bank: BankRecords) => [
  ...bank.roles.map(({ id }) => JSON.stringify(['role', id])),
  ...bank.projects.map(({ id }) => JSON.stringify(['project', id])),
  ...bank.facts.map(({ id }) => JSON.stringify(['fact', id])),
  ...bank.technologies.map(({ id }) => JSON.stringify(['technology', id])),
  ...bank.education.map(({ id }) => JSON.stringify(['education', id])),
  ...bank.certifications.map(({ id }) => JSON.stringify(['certification', id])),
];

function versionWithSources(bank: BankRecords, digest: string) {
  return [digest, ...sourceIdsOf(bank).toSorted()].join('\n');
}

export const linkedInBankVersion = (bank: BankRecords, profile: ProfileLines) =>
  versionWithSources(bank, Manifest.digestOf(versionOf(bank, profile)));

export const linkedInEditedVersion = (bank: BankRecords, bankVersion: string) =>
  versionWithSources(bank, bankVersion.split('\n', 1)[0] ?? '');

export const linkedInVersionMatches = (
  bank: BankRecords,
  profile: ProfileLines,
  bankVersion: string,
) => bankVersion.split('\n', 1)[0] === Manifest.digestOf(versionOf(bank, profile));

export function linkedInSourcesRemoved(bank: BankRecords, bankVersion: string) {
  const sources = new Set(sourceIdsOf(bank));
  return bankVersion
    .split('\n')
    .slice(1)
    .some((id) => !sources.has(id));
}

export function linkedInRolesOf(bank: BankRecords) {
  const roles = Tree.bankTree(bank.roles, bank.projects, bank.facts).roles.filter(
    ({ role }) => role.resumeRole !== 'omit',
  );
  return [
    ...roles.filter(({ role }) => !RoleKind.isSideRole(role)),
    ...roles.filter(
      ({ role, projects }) =>
        RoleKind.isSideRole(role) &&
        projects.some(({ facts }) => facts.some(({ text }) => text.trim())),
    ),
  ];
}

export function roleTexts(role: BankRecords['roles'][number]) {
  return [
    role.title,
    role.standardTitle ?? '',
    role.employer,
    role.legalName ?? '',
    role.location ?? '',
    ...ResumeCareer.monthWords(role.start),
    ...ResumeCareer.monthWords(role.end),
    ...(role.end ? [] : ['Present']),
  ].filter(Boolean);
}

export function projectTexts(project: BankRecords['projects'][number], bank: BankRecords) {
  return [
    project.name,
    project.context,
    project.action,
    project.result,
    project.learning,
    project.teamSize ?? '',
    project.partners ?? '',
    project.reach ?? '',
    ...bank.technologies.filter((chip) => chip.projectId === project.id).map((chip) => chip.name),
  ]
    .map((value) => value.trim())
    .filter(Boolean);
}

export function summarySourcesOf(bank: BankRecords, profile: ProfileLines) {
  const { jobCareer, sideCareer } = ResumeCareer.careerEnvelopeOf(
    new Map(bank.roles.map((role) => [role.id, role])),
    new Map(bank.projects.map((project) => [project.id, project])),
    bank.technologies,
  );
  return [
    profile.headline,
    profile.pitch,
    ...jobCareer,
    ...sideCareer,
    ...bank.education.flatMap((school) => [
      school.school,
      school.degree,
      school.field,
      school.honors,
      ...ResumeCareer.monthWords(school.start),
      ...ResumeCareer.monthWords(school.end),
    ]),
    ...bank.certifications.flatMap((item) => [item.name, item.issuer, item.year]),
  ].filter(Boolean);
}

export function linkedInEditSources(bank: BankRecords, profile: ProfileLines, roleId?: string) {
  const roles = linkedInRolesOf(bank).filter(
    ({ role }) => roleId === undefined || role.id === roleId,
  );
  const facts = roles.flatMap(({ projects }) =>
    projects.flatMap((node) => node.facts.filter((fact) => fact.text.trim())),
  );
  const roleSources = roles.flatMap(({ role, projects }) => [
    ...roleTexts(role),
    ...projects.flatMap(({ project }) => projectTexts(project, bank)),
  ]);
  const sources = [...roleSources, ...facts.map((fact) => fact.text)];
  if (roleId !== undefined) {
    return { sources, factIds: facts.map(({ id }) => id), found: roles.length > 0 };
  }
  const outside = bank.projects.filter((project) => project.roleId === '');
  const outsideIds = new Set(outside.map(({ id }) => id));
  return {
    sources: [
      ...summarySourcesOf(bank, profile),
      ...sources,
      ...outside.flatMap((project) => projectTexts(project, bank)),
      ...bank.facts.filter((fact) => outsideIds.has(fact.projectId)).map((fact) => fact.text),
    ],
    factIds: [],
    found: true,
  };
}

export function linkedInTextProblem(
  section: Section,
  value: string,
  sources: ReadonlyArray<string>,
): string | undefined {
  const max = Linkedin.linkedinLimits[section];
  if (value.length > max) {
    return `Use at most ${max.toLocaleString('en-US')} characters.`;
  }
  if (section === 'headline' && /[\r\n]/u.test(value)) {
    return 'Keep the headline to one line.';
  }
  let problem: string | null = null;
  for (const line of value.split(/\r?\n/u)) {
    problem = ResumeClaims.claimProblem(line.replace(/^\s*[-•*]\s+/u, ''), sources);
    if (problem) {
      break;
    }
  }
  return problem ?? undefined;
}
