import { agentStatsRecord, factSources, uploadAgentStats } from '@repo/bank/contract/agent-stats';
import {
  addCertification,
  addEducation,
  certificationRecord,
  deleteCertification,
  deleteEducation,
  editCertification,
  editEducation,
  educationRecord,
} from '@repo/bank/contract/credentials';
import { importBankBlock, mineGithubRepo } from '@repo/bank/contract/import-route';
import { addMark, bankLimits, monthText as month } from '@repo/bank/contract/limits';
import { roleKindField } from '@repo/bank/contract/role-kind';
import {
  acceptSuggestion,
  dismissSuggestion,
  suggestionRecord,
  suggestWording,
  suggestWordingJob,
} from '@repo/bank/contract/suggestions';
import {
  addTechnology,
  confirmTechnology,
  dismissTechnology,
  findTechnologiesJob,
  removeTechnology,
} from '@repo/bank/contract/technology-commands';
import { command } from '@repo/sync/contract/command';
import { defineContract } from '@repo/sync/contract/define';
import { organizationGroup } from '@repo/sync/contract/engine-groups';
import { oneOf, optional, text } from '@repo/sync/contract/fields';
import { record } from '@repo/sync/contract/record';
import type { RowOf } from '@repo/sync/contract/record';
import { route } from '@repo/sync/contract/route';

/**
 * The contract of the knowledge bank: the owner's work as a tree of three
 * levels (a role holds projects, a project holds facts), plus schools and
 * certifications. Each is stored once, and the studio and the public page
 * read the same records. The object pool, the server, the manifest and each
 * tool read this file. The commands take plain values and name each record
 * by its ID, so the Home chat can run the same commands.
 */

/**
 * The website of a role. A command takes a bare domain or a whole link. The
 * bank stores a job's `https://` origin, such as `https://nba.com`, a side
 * project's whole link, or '' for none. See `roleWebsiteOf` in `checks.ts`.
 */
const website = text({ max: bankLimits.website });

const roleFields = {
  employer: text({ max: bankLimits.employer }),
  title: text({ max: bankLimits.title }),
  start: month,
  end: month,
};

/**
 * The fields of a role that a recruiter's parser reads, beside the
 * employer's own title: the industry-standard title, such as "Senior
 * Software Engineer"; the place of the work, such as "Berlin, Germany" or
 * "Remote"; and the employer's legal name for a resume, such as "Acme,
 * Inc.", where '' means the employer as typed.
 */
const roleParserFields = {
  standardTitle: text({ max: bankLimits.title }),
  location: text({ max: bankLimits.location }),
  legalName: text({ max: bankLimits.employer }),
};

const projectFields = {
  name: text({ max: bankLimits.name }),
  context: text({ max: bankLimits.part }),
  action: text({ max: bankLimits.part }),
  result: text({ max: bankLimits.part }),
  learning: text({ max: bankLimits.part }),
};

/**
 * The scope of a project, in short lines: the size of the team, the partner
 * teams, and the users or the scale it reached. A project keeps no dates.
 */
const scopeFields = {
  teamSize: text({ max: bankLimits.scope }),
  partners: text({ max: bankLimits.scope }),
  reach: text({ max: bankLimits.scope }),
};

/**
 * What a resume does with a role: `primary` for a main job, `concurrent` for
 * one held beside another, `early` for an early-career one, and `omit` for
 * one that stays off Experience with its bullets. '' is not marked, which a
 * resume reads as `primary`.
 */
const resumeRoles = ['', 'primary', 'concurrent', 'early', 'omit'] as const;
const resumeRoleField = oneOf(...resumeRoles);

/** The owner's tier of a fact: an outcome, a design, a build or running it. '' is not marked. */
const factTiers = ['', 'impact', 'architecture', 'implementation', 'ops'] as const;
const factTierField = oneOf(...factTiers);

/** The fields of a role that an add or an edit may name, each one optional. */
const roleInput = {
  kind: optional(roleKindField),
  employer: optional(roleFields.employer),
  website: optional(website),
  title: optional(roleFields.title),
  standardTitle: optional(roleParserFields.standardTitle),
  location: optional(roleParserFields.location),
  legalName: optional(roleParserFields.legalName),
  resumeRole: optional(resumeRoleField),
  start: optional(month),
  end: optional(month),
};

/** The words and the scope of a project that an add or an edit may name, each one optional. */
const projectInput = {
  name: optional(projectFields.name),
  context: optional(projectFields.context),
  action: optional(projectFields.action),
  result: optional(projectFields.result),
  learning: optional(projectFields.learning),
  teamSize: optional(scopeFields.teamSize),
  partners: optional(scopeFields.partners),
  reach: optional(scopeFields.reach),
};

const factText = text({ max: bankLimits.fact });

/**
 * A role: a time of work at one employer, or a side project of the owner's
 * own (see `roleKinds`). An empty `start` is not set yet, and an empty `end`
 * means the owner works there now. A "Private" role keeps itself, its
 * projects and their facts off the public page. Dates are ISO strings. A
 * record that a device saved before `website`, `standardTitle`, `location`,
 * `legalName`, `kind` or `resumeRole` lacks it: read a missing one as '', and
 * a missing `kind` as `job`, with `roleKindOf`. See `resumeRoles`.
 */
export const roleRecord = record('Role', {
  fields: {
    id: 'string',
    kind: optional(roleKindField),
    ...roleFields,
    website: optional(website),
    standardTitle: optional(roleParserFields.standardTitle),
    location: optional(roleParserFields.location),
    legalName: optional(roleParserFields.legalName),
    resumeRole: optional(resumeRoleField),
    private: 'boolean',
    createdAt: 'string',
    updatedAt: 'string',
  },
  groups: [organizationGroup.ofScope],
});
export type Role = RowOf<typeof roleRecord>;

/**
 * A project: a named piece of work in four parts, called CARL. `roleId` names
 * its role, and '' means a project that belongs to no employer. A private
 * project keeps itself and its facts off the public page. `active` is the
 * switch "Actively working on", which puts the project first among the
 * latest. It came after the first release, so read a missing one as false.
 * The scope came later too: read a missing `teamSize`, `partners` or `reach`
 * as ''.
 */
export const projectRecord = record('Project', {
  fields: {
    id: 'string',
    roleId: 'string',
    ...projectFields,
    teamSize: optional(scopeFields.teamSize),
    partners: optional(scopeFields.partners),
    reach: optional(scopeFields.reach),
    active: 'boolean?',
    private: 'boolean',
    createdAt: 'string',
    updatedAt: 'string',
  },
  groups: [organizationGroup.ofScope],
});
export type Project = RowOf<typeof projectRecord>;

/**
 * A fact: one true sentence of one project. A private fact stays off the
 * public page. `source` is in `fact-source.ts`. `tier` is in `factTiers`:
 * read a missing one as ''.
 */
export const factRecord = record('Fact', {
  fields: {
    id: 'string',
    projectId: 'string',
    text: factText,
    source: optional(oneOf(...factSources)),
    tier: optional(factTierField),
    private: 'boolean',
    createdAt: 'string',
    updatedAt: 'string',
  },
  groups: [organizationGroup.ofScope],
});
export type Fact = RowOf<typeof factRecord>;

/**
 * The states of a technology on a project. The server finds a technology as
 * `suggested`; the owner confirms it or dismisses it. Only a `confirmed` one
 * counts. A `dismissed` one is remembered, so the server never suggests it
 * again, and the screen does not show it.
 */
export const technologyStatuses = ['confirmed', 'suggested', 'dismissed'] as const;
export type TechnologyStatus = (typeof technologyStatuses)[number];

const technologyText = text({ max: bankLimits.technology });

/**
 * A technology on a project, such as Next.js. Its ID is `<projectId>:<key>`,
 * so a project holds each key once. `key` is the catalog key, or the key of
 * a name the catalog lacks (see `technologyKeyOf`). `source` says who put it
 * there: the owner typed it, or the server found it in the project's text.
 * `evidence` is the passage that names a found one, or ''.
 */
export const technologyRecord = record('ProjectTechnology', {
  fields: {
    id: 'string',
    projectId: 'string',
    key: technologyText,
    name: technologyText,
    status: oneOf(...technologyStatuses),
    source: oneOf('owner', 'found'),
    evidence: text({ max: bankLimits.evidence }),
    createdAt: 'string',
    updatedAt: 'string',
  },
  groups: [organizationGroup.ofScope],
});
export type ProjectTechnology = RowOf<typeof technologyRecord>;

/** The ID of the technology with this key on this project. */
export const technologyIdOf = (projectId: string, key: string) => `${projectId}:${key}`;

/** The kinds of record in the bank that the owner may mark "Private", as `bank/mark-private` names them. */
export const bankKinds = ['role', 'project', 'fact', 'education', 'certification'] as const;
export type BankKind = (typeof bankKinds)[number];

/**
 * Adds a role. A field left out starts empty, and the role starts as one
 * that the owner holds now. It shows at once. The server refuses a month
 * that is not one, an end before the start, or a website that is not one.
 */
export const addRole = command('bank/add-role', {
  input: {
    id: 'new-id',
    ...roleInput,
    ...addMark,
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
});

/**
 * Changes the fields of a role that the input names. A field left out keeps
 * its value, so two edits of two fields both stand. An `end` of '' makes it
 * a role that the owner holds now, and a `website` of '' clears it.
 */
export const editRole = command('bank/edit-role', {
  input: {
    id: 'string',
    ...roleInput,
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Deletes a role with each of its projects and their facts. A role that is gone already stays gone. */
export const deleteRole = command('bank/delete-role', {
  input: { id: 'string' },
  waits: 'local',
  access: 'organization',
  refuses: [],
});

/**
 * Adds a project to a role, or to no employer with a `roleId` of ''. A part
 * left out starts empty. The server refuses a role that does not exist.
 */
export const addProject = command('bank/add-project', {
  input: {
    id: 'new-id',
    roleId: 'string',
    ...projectInput,
    ...addMark,
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
});

/**
 * Changes the name, the parts, the scope, the role or the switch "Actively
 * working on" of a project. A field left out keeps its value. A `roleId` of '' moves the
 * project to no employer.
 */
export const editProject = command('bank/edit-project', {
  input: {
    id: 'string',
    roleId: 'string?',
    ...projectInput,
    active: 'boolean?',
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: [],
});

/** Deletes a project with each of its facts. A project that is gone already stays gone. */
export const deleteProject = command('bank/delete-project', {
  input: { id: 'string' },
  waits: 'local',
  access: 'organization',
  refuses: [],
});

/** Adds a fact to a project. The server refuses a project that does not exist, and an ID of the agent stats. */
export const addFact = command('bank/add-fact', {
  input: {
    id: 'new-id',
    projectId: 'string',
    text: optional(factText),
    tier: optional(factTierField),
    ...addMark,
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
});

/**
 * Changes the sentence of a fact, and its tier when the input names one. The
 * server refuses a fact that the agent stats keep.
 */
export const editFact = command('bank/edit-fact', {
  input: { id: 'string', text: factText, tier: optional(factTierField), at: 'now' },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Deletes one fact. A fact that is gone already stays gone. */
export const deleteFact = command('bank/delete-fact', {
  input: { id: 'string' },
  waits: 'local',
  access: 'organization',
  refuses: [],
});

/**
 * Marks a role, a project, a fact, a school or a certification "Private",
 * or public again. It touches
 * the invariant that nothing private reaches the public page, so the screen
 * waits for the server and shows the mark as pending until it answers.
 */
export const markPrivate = command('bank/mark-private', {
  input: {
    record: oneOf(...bankKinds),
    id: 'string',
    private: 'boolean',
    at: 'now',
  },
  waits: 'server',
  access: 'organization',
  refuses: [],
});

/** The public read of the bank: what a visitor may know, and nothing else, for each request of the public page. */
export const readPublicBank = route('bank/read-public', {
  method: 'GET',
  path: '/public/bank',
  body: 'none',
  says: 'The server of the public page reads the bank without what the owner marked Private.',
});

export const bankContract = defineContract('bank', {
  records: [
    roleRecord,
    projectRecord,
    factRecord,
    technologyRecord,
    educationRecord,
    certificationRecord,
    suggestionRecord,
    agentStatsRecord,
  ],
  commands: [
    addRole,
    editRole,
    deleteRole,
    addProject,
    editProject,
    deleteProject,
    addFact,
    editFact,
    deleteFact,
    markPrivate,
    addTechnology,
    confirmTechnology,
    dismissTechnology,
    removeTechnology,
    addEducation,
    editEducation,
    deleteEducation,
    addCertification,
    editCertification,
    deleteCertification,
    suggestWording,
    acceptSuggestion,
    dismissSuggestion,
  ],
  loads: [],
  jobs: [findTechnologiesJob, suggestWordingJob],
  routes: [readPublicBank, uploadAgentStats, importBankBlock, mineGithubRepo],
});
