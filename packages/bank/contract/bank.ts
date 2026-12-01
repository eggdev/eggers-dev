import { command } from '@repo/sync/contract/command';
import { defineContract } from '@repo/sync/contract/define';
import { organizationGroup } from '@repo/sync/contract/engine-groups';
import { oneOf, optional, text } from '@repo/sync/contract/fields';
import { job } from '@repo/sync/contract/job';
import { record } from '@repo/sync/contract/record';
import type { RowOf } from '@repo/sync/contract/record';
import { route } from '@repo/sync/contract/route';

/**
 * The contract of the knowledge bank: the owner's work as a tree of three
 * levels. A role holds projects, and a project holds facts. Each one is
 * stored once, and the studio and the public page read the same records.
 * The object pool, the server, the manifest and each tool read this file.
 *
 * The commands take plain values and name each record by its ID, so the
 * Home chat can run the same commands later. None offers an agent tool yet.
 */

/** The longest value of each text. The fields below, the checks and the screens read them. */
export const bankLimits = {
  employer: 120,
  /** As long as a job's link may be. A stored website is an origin, so it is shorter. */
  website: 500,
  title: 160,
  name: 200,
  part: 4000,
  fact: 500,
  /** The name and the key of a technology, such as "Cloudflare Workers". */
  technology: 60,
  /** The passage of a project's text that names a technology the server found. */
  evidence: 300,
} as const;

/** A month as the bank stores it: `YYYY-MM`, such as `2024-03`, or '' for none. */
const month = text({ max: 7 });

/**
 * The employer's website. A command takes a bare domain or a whole link, and
 * the bank stores its `https://` origin, such as `https://nba.com`, or ''
 * for none. See `websiteOf` in `checks.ts`.
 */
const website = text({ max: bankLimits.website });

const roleFields = {
  employer: text({ max: bankLimits.employer }),
  title: text({ max: bankLimits.title }),
  start: month,
  end: month,
};

const projectFields = {
  name: text({ max: bankLimits.name }),
  context: text({ max: bankLimits.part }),
  action: text({ max: bankLimits.part }),
  result: text({ max: bankLimits.part }),
  learning: text({ max: bankLimits.part }),
};

const factText = text({ max: bankLimits.fact });

/**
 * A role: a time of work at one employer. An empty `start` is not set yet.
 * An empty `end` means the owner works there now. A role that the owner
 * marked "Private" keeps itself, its projects and their facts off the public
 * page. Dates are ISO strings. `website` came after the first release, so a
 * record that a device saved before it has none: read a missing one as ''.
 */
export const roleRecord = record('Role', {
  fields: {
    id: 'string',
    ...roleFields,
    website: optional(website),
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
 */
export const projectRecord = record('Project', {
  fields: {
    id: 'string',
    roleId: 'string',
    ...projectFields,
    active: 'boolean?',
    private: 'boolean',
    createdAt: 'string',
    updatedAt: 'string',
  },
  groups: [organizationGroup.ofScope],
});
export type Project = RowOf<typeof projectRecord>;

/** A fact: one true sentence about the work of one project. A private fact stays off the public page. */
export const factRecord = record('Fact', {
  fields: {
    id: 'string',
    projectId: 'string',
    text: factText,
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

/** The kinds of record in the bank, as `bank/mark-private` names them. */
export type BankKind = 'role' | 'project' | 'fact';

/**
 * Adds a role. A field left out starts empty, and the role starts as one
 * that the owner holds now. It shows at once. The server refuses a month
 * that is not one, an end before the start, or a website that is not one.
 */
export const addRole = command('bank/add-role', {
  input: {
    id: 'new-id',
    employer: optional(roleFields.employer),
    website: optional(website),
    title: optional(roleFields.title),
    start: optional(month),
    end: optional(month),
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
  tool: 'none',
});

/**
 * Changes the fields of a role that the input names. A field left out keeps
 * its value, so two edits of two fields both stand. An `end` of '' makes it
 * a role that the owner holds now, and a `website` of '' clears it.
 */
export const editRole = command('bank/edit-role', {
  input: {
    id: 'string',
    employer: optional(roleFields.employer),
    website: optional(website),
    title: optional(roleFields.title),
    start: optional(month),
    end: optional(month),
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
  tool: 'none',
});

/** Deletes a role with each of its projects and their facts. A role that is gone already stays gone. */
export const deleteRole = command('bank/delete-role', {
  input: { id: 'string' },
  waits: 'local',
  access: 'organization',
  refuses: [],
  tool: 'none',
});

/**
 * Adds a project to a role, or to no employer with a `roleId` of ''. A part
 * left out starts empty. The server refuses a role that does not exist.
 */
export const addProject = command('bank/add-project', {
  input: {
    id: 'new-id',
    roleId: 'string',
    name: optional(projectFields.name),
    context: optional(projectFields.context),
    action: optional(projectFields.action),
    result: optional(projectFields.result),
    learning: optional(projectFields.learning),
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: [],
  tool: 'none',
});

/**
 * Changes the name, the parts, the role or the switch "Actively working on"
 * of a project. A field left out keeps its value. A `roleId` of '' moves the
 * project to no employer.
 */
export const editProject = command('bank/edit-project', {
  input: {
    id: 'string',
    roleId: 'string?',
    name: optional(projectFields.name),
    context: optional(projectFields.context),
    action: optional(projectFields.action),
    result: optional(projectFields.result),
    learning: optional(projectFields.learning),
    active: 'boolean?',
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: [],
  tool: 'none',
});

/** Deletes a project with each of its facts. A project that is gone already stays gone. */
export const deleteProject = command('bank/delete-project', {
  input: { id: 'string' },
  waits: 'local',
  access: 'organization',
  refuses: [],
  tool: 'none',
});

/** Adds a fact to a project. The server refuses a project that does not exist. */
export const addFact = command('bank/add-fact', {
  input: { id: 'new-id', projectId: 'string', text: optional(factText), at: 'now' },
  waits: 'local',
  access: 'organization',
  refuses: [],
  tool: 'none',
});

/** Changes the sentence of a fact. */
export const editFact = command('bank/edit-fact', {
  input: { id: 'string', text: factText, at: 'now' },
  waits: 'local',
  access: 'organization',
  refuses: [],
  tool: 'none',
});

/** Deletes one fact. A fact that is gone already stays gone. */
export const deleteFact = command('bank/delete-fact', {
  input: { id: 'string' },
  waits: 'local',
  access: 'organization',
  refuses: [],
  tool: 'none',
});

/**
 * Marks a role, a project or a fact "Private", or public again. It touches
 * the invariant that nothing private reaches the public page, so the screen
 * waits for the server and shows the mark as pending until it answers.
 */
export const markPrivate = command('bank/mark-private', {
  input: {
    record: oneOf('role', 'project', 'fact'),
    id: 'string',
    private: 'boolean',
    at: 'now',
  },
  waits: 'server',
  access: 'organization',
  refuses: [],
  tool: 'none',
});

/**
 * Adds a technology that the owner typed to a project, as confirmed. `key`
 * is `technologyOf(name).key`, which the screen and the server both work
 * out. A technology the project holds already, in any state, becomes a
 * confirmed one. The server refuses a key that is not the key of the name.
 */
export const addTechnology = command('bank/add-technology', {
  input: { projectId: 'string', key: technologyText, name: technologyText, at: 'now' },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
  tool: 'none',
});

/** Confirms a suggested technology, so it counts. A confirmed one stays as it is. */
export const confirmTechnology = command('bank/confirm-technology', {
  input: { id: 'string', at: 'now' },
  waits: 'local',
  access: 'organization',
  refuses: [],
  tool: 'none',
});

/**
 * Dismisses a suggested technology. The bank remembers it, so the server
 * never suggests it again. A confirmed one stays: the owner removes it.
 */
export const dismissTechnology = command('bank/dismiss-technology', {
  input: { id: 'string', at: 'now' },
  waits: 'local',
  access: 'organization',
  refuses: [],
  tool: 'none',
});

/**
 * Removes a confirmed technology from a project. The bank remembers it as
 * dismissed, so the server does not suggest it again; the owner may add it
 * again by typing it.
 */
export const removeTechnology = command('bank/remove-technology', {
  input: { id: 'string', at: 'now' },
  waits: 'local',
  access: 'organization',
  refuses: [],
  tool: 'none',
});

/**
 * Finds the technologies in the text and the facts of one project, and
 * writes each new one as a suggestion. A change to the text or the facts
 * asks for it, after a pause, so a run of edits asks once.
 */
export const findTechnologiesJob = job('bank/find-technologies', {
  payload: { projectId: 'string' },
});

/**
 * The public read of the bank: what a visitor may know, and nothing else.
 * The public page calls it from the server for each request.
 */
export const readPublicBank = route('bank/read-public', {
  method: 'GET',
  path: '/public/bank',
  body: 'none',
  says: 'The server of the public page reads the bank without what the owner marked Private.',
});

export const bankContract = defineContract('bank', {
  records: [roleRecord, projectRecord, factRecord, technologyRecord],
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
  ],
  loads: [],
  jobs: [findTechnologiesJob],
  routes: [readPublicBank],
});
