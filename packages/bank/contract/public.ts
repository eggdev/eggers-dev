import type { Fact, Project, ProjectTechnology, Role } from '@repo/bank/contract/bank';
import type { Certification, Education } from '@repo/bank/contract/credentials';
import * as RoleKind from '@repo/bank/contract/role-kind';
import * as Tree from '@repo/bank/contract/tree';
import type { ProjectNode, RoleNode } from '@repo/bank/contract/tree';
import * as ContractFields from '@repo/sync/contract/fields';
import type { TypeOf } from '@repo/sync/contract/fields';

/**
 * The public form of the bank: the one function that decides what a visitor
 * may get from it. A private role hides itself and everything under it. A
 * private project hides itself and its facts. A private fact, school or
 * certification hides itself.
 * The public route sends this form and nothing else, and the public page
 * checks each answer against these fields before it reads it.
 */

const publicProject = ContractFields.shape({
  name: 'string',
  context: 'string',
  action: 'string',
  result: 'string',
  learning: 'string',
  facts: ContractFields.list('string'),
  technologies: ContractFields.optional(ContractFields.list('string')),
  active: 'boolean?',
  teamSize: 'string?',
  partners: 'string?',
  reach: 'string?',
});

const publicEducation = ContractFields.shape({
  school: 'string',
  degree: 'string',
  field: 'string',
  start: 'string',
  end: 'string',
  honors: 'string',
});

const publicCertification = ContractFields.shape({
  name: 'string',
  issuer: 'string',
  year: 'string',
  expires: 'string',
  link: 'string',
});

const sideFields = {
  employer: 'string',
  website: 'string',
  title: 'string',
  start: 'string',
  end: 'string',
  projects: ContractFields.list(publicProject),
} as const;

const publicRole = ContractFields.shape({
  ...sideFields,
  standardTitle: 'string?',
  location: 'string?',
  legalName: 'string?',
});

/** A side project as a visitor may see it: a role's fields with none that only an employer has. */
const publicSideProject = ContractFields.shape(sideFields);

/**
 * The fields of the public bank. It holds no ID, no "Private" mark, no time
 * and no count, so nothing in it tells what was left out. `projects` holds
 * the projects that belong to no employer. A month is `YYYY-MM` or '', and
 * an empty `end` is a role that the owner holds now. `website` is the
 * employer's `https://` origin, or ''. `technologies` holds the names of the
 * confirmed technologies of a project, by name, and `active` is its switch
 * "Actively working on". Both came after the first release, so they are
 * optional. So are the fields that came later still: a role's
 * `standardTitle`, `location` and `legalName`, a project's scope, and the
 * public schools and certifications.
 *
 * `roles` holds the jobs, the work history. `sideProjects` holds the side
 * roles: `employer` is the side project's name, `title` the owner's part
 * and `website` its whole public link. It holds no legal name, standard
 * title or location, which only an employer has. It came later too, so it
 * is optional, and a missing one is none.
 */
export const publicBankFields = {
  roles: ContractFields.list(publicRole),
  sideProjects: ContractFields.optional(ContractFields.list(publicSideProject)),
  projects: ContractFields.list(publicProject),
  education: ContractFields.optional(ContractFields.list(publicEducation)),
  certifications: ContractFields.optional(ContractFields.list(publicCertification)),
} as const;
export type PublicBank = TypeOf<typeof publicBankFields>;
export type PublicBankProject = PublicBank['projects'][number];
export type PublicBankRole = PublicBank['roles'][number];

/** The names of the confirmed technologies of each project, by name. */
export function confirmedNames(technologies: ReadonlyArray<ProjectTechnology>) {
  const names = new Map<string, string[]>();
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
  namesOf: (projectId: string) => string[],
): PublicBankProject {
  return {
    name: project.name.trim(),
    context: project.context.trim(),
    action: project.action.trim(),
    result: project.result.trim(),
    learning: project.learning.trim(),
    facts: facts.map((fact) => fact.text.trim()).filter((text) => text !== ''),
    technologies: namesOf(project.id),
    active: project.active ?? false,
    teamSize: (project.teamSize ?? '').trim(),
    partners: (project.partners ?? '').trim(),
    reach: (project.reach ?? '').trim(),
  };
}

/** The schools and the certifications of the owner, which `publicBankOf` reads beside the tree. */
export type Credentials = {
  readonly education: ReadonlyArray<Education>;
  readonly certifications: ReadonlyArray<Certification>;
};

/** Bank records for a surface that may only use public sources, before projecting away IDs. */
export type BankRecords = Credentials & {
  readonly roles: ReadonlyArray<Role>;
  readonly projects: ReadonlyArray<Project>;
  readonly facts: ReadonlyArray<Fact>;
  readonly technologies: ReadonlyArray<ProjectTechnology>;
};

/** A hidden or missing parent hides all of its descendants as well. */
export function publicBankRecordsOf(bank: BankRecords): BankRecords {
  const roles = bank.roles.filter((role) => !role.private);
  const roleIds = new Set(roles.map((role) => role.id));
  const projects = bank.projects.filter(
    (project) => !project.private && (project.roleId === '' || roleIds.has(project.roleId)),
  );
  const projectIds = new Set(projects.map((project) => project.id));
  return {
    roles,
    projects,
    facts: bank.facts.filter((fact) => !fact.private && projectIds.has(fact.projectId)),
    technologies: bank.technologies.filter((chip) => projectIds.has(chip.projectId)),
    education: bank.education.filter((school) => !school.private),
    certifications: bank.certifications.filter((item) => !item.private),
  };
}

const byCreation = (a: { createdAt: string; id: string }, b: { createdAt: string; id: string }) =>
  a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);

/** The schools that a visitor may see: none marked private, the latest end first, each field trimmed. */
function publicEducationOf(education: ReadonlyArray<Education>) {
  return education
    .toSorted(byCreation)
    .toSorted((a, b) => (b.end || '9999-12').localeCompare(a.end || '9999-12'))
    .map((school) => ({
      school: school.school.trim(),
      degree: school.degree.trim(),
      field: school.field.trim(),
      start: school.start,
      end: school.end,
      honors: school.honors.trim(),
    }))
    .filter((school) => school.school !== '' || school.degree !== '');
}

/** The certifications that a visitor may see: none marked private, the latest year first. */
function publicCertificationsOf(certifications: ReadonlyArray<Certification>) {
  return certifications
    .toSorted(byCreation)
    .toSorted((a, b) => b.year.localeCompare(a.year))
    .map((certification) => ({
      name: certification.name.trim(),
      issuer: certification.issuer.trim(),
      year: certification.year,
      expires: certification.expires,
      link: certification.link,
    }))
    .filter((certification) => certification.name !== '');
}

/**
 * The bank as a visitor may see it, in the order of the studio, with the
 * side roles apart from the jobs. A project
 * whose role is gone, and a fact whose project is gone, are left out with
 * it. A technology goes only with its public project, and only once the
 * owner confirmed it. A school or a certification goes unless the owner
 * marked it private.
 */
export function publicBankOf(
  roles: ReadonlyArray<Role>,
  projects: ReadonlyArray<Project>,
  facts: ReadonlyArray<Fact>,
  technologies: ReadonlyArray<ProjectTechnology> = [],
  credentials?: Credentials,
): PublicBank {
  const bank = publicBankRecordsOf({
    roles,
    projects,
    facts,
    technologies,
    education: credentials?.education ?? [],
    certifications: credentials?.certifications ?? [],
  });
  const tree = Tree.bankTree(bank.roles, bank.projects, bank.facts);
  const namesOf = confirmedNames(bank.technologies);
  const publicProjectsOf = (nodes: ReadonlyArray<ProjectNode>) =>
    nodes.map((node) => publicProjectOf(node, namesOf));
  const sideOf = ({ role, projects: nodes }: RoleNode) => ({
    employer: role.employer.trim(),
    website: role.website ?? '',
    title: role.title.trim(),
    start: role.start,
    end: role.end,
    projects: publicProjectsOf(nodes),
  });
  return {
    roles: tree.roles
      .filter((node) => !RoleKind.isSideRole(node.role))
      .map((node) => ({
        ...sideOf(node),
        standardTitle: (node.role.standardTitle ?? '').trim(),
        location: (node.role.location ?? '').trim(),
        legalName: (node.role.legalName ?? '').trim(),
      })),
    sideProjects: tree.roles.filter((node) => RoleKind.isSideRole(node.role)).map(sideOf),
    projects: publicProjectsOf(tree.outside),
    education: publicEducationOf(bank.education),
    certifications: publicCertificationsOf(bank.certifications),
  };
}
