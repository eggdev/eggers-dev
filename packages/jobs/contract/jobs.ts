import {
  addContact,
  applicationFields,
  contactRecord,
  editApplication,
  editContact,
  postingFields,
  removeContact,
  stages,
} from '@repo/jobs/contract/applications';
import {
  boardIndexRecord,
  indexDirectory,
  indexDirectoryBoardsJob,
} from '@repo/jobs/contract/board-index';
import { pullBoardsJob, readBoardOpenings } from '@repo/jobs/contract/board-openings';
import { searchBoardOpenings } from '@repo/jobs/contract/board-search';
import { boardSummaryRecord } from '@repo/jobs/contract/board-summaries';
import { careerDirectionFields } from '@repo/jobs/contract/career-direction';
import { fitCheckFields } from '@repo/jobs/contract/fit-checks';
import { checkModelJob, rateJobJob, rateNewJobsJob } from '@repo/jobs/contract/fit-jobs';
import { hardStopFields } from '@repo/jobs/contract/hard-stops';
import {
  interviewPrepRecord,
  writeInterviewPrep,
  writeInterviewPrepJob,
} from '@repo/jobs/contract/interview-prep';
import {
  editLinkedIn,
  linkedinRecord,
  writeLinkedIn,
  writeLinkedInJob,
} from '@repo/jobs/contract/linkedin';
import { fitProblems } from '@repo/jobs/contract/problems';
import { promptAlertsField } from '@repo/jobs/contract/prompt-guard';
import { readPublicResume } from '@repo/jobs/contract/public-resume';
import {
  editResume,
  resumeRecord,
  saveResumeSnapshot,
  writeResume,
  writeResumeJob,
} from '@repo/jobs/contract/resume';
import {
  readCatalogJob,
  readHackerNewsJob,
  readXJob,
  setSource,
  sourceIds,
  sourceRecord,
} from '@repo/jobs/contract/sources';
import { triageDigestRecord } from '@repo/jobs/contract/triage-digest';
import { command } from '@repo/sync/contract/command';
import { defineContract } from '@repo/sync/contract/define';
import { organizationGroup } from '@repo/sync/contract/engine-groups';
import { list, oneOf, optional, shape, text } from '@repo/sync/contract/fields';
import { job } from '@repo/sync/contract/job';
import { record } from '@repo/sync/contract/record';
import type { RowOf } from '@repo/sync/contract/record';

/**
 * The contract of jobs: the watched companies, the preferences, the jobs and
 * the state of the pull of job boards. Every record is private to the owner:
 * the board openings route also requires the owner's identity.
 * The commands take plain values and name each record by its ID.
 */

/** The longest value of each text. The fields below, the checks and the screens read them. */
export const jobsLimits = {
  company: 120,
  link: 500,
  title: 200,
  place: 160,
  posting: 20_000,
  word: 60,
  words: 40,
  fitSummary: 600,
  fitLine: 300,
  fitLines: 6,
  /** The most technologies of one posting that a rating matches. */
  fitTechnologies: 30,
  /** The latest projects that a rating keeps for each matched technology. */
  fitTechnologyProjects: 3,
} as const;

/**
 * Why the studio could not read a job board: it did not answer, its link no
 * longer exists, or it sent something the studio cannot read. '' is a read
 * that worked. `boards.ts` holds the sentence of each.
 */
export const readProblems = ['', 'no-answer', 'gone', 'unreadable'] as const;
export type ReadProblem = (typeof readProblems)[number];

const companyName = text({ max: jobsLimits.company });
const link = text({ max: jobsLimits.link });
const words = list(text({ max: jobsLimits.word }));
const stage = oneOf(...stages);
const problem = oneOf(...readProblems);

/**
 * A watched company: its name and the link to its job board. `boardUrl` is
 * the link as `boards.ts` writes it, on Greenhouse, Lever or Ashby. The pull
 * writes the last read: when (`lastReadAt`, '' before the first), how many
 * postings the board held, how many suit the preferences, and the problem of
 * a read that failed. A failed read keeps the counts of the last good one.
 */
export const watchedCompanyRecord = record('WatchedCompany', {
  fields: {
    id: 'string',
    name: companyName,
    boardUrl: link,
    lastReadAt: 'string',
    lastPostingCount: 'integer',
    lastKeptCount: 'integer',
    lastProblem: problem,
    createdAt: 'string',
    updatedAt: 'string',
  },
  groups: [organizationGroup.ofScope],
});
export type WatchedCompany = RowOf<typeof watchedCompanyRecord>;

/** The ID of the one preferences record of an organization. */
export const preferencesId = 'preferences';

/**
 * What the owner looks for: words that a title must hold (any of them), words
 * that rule a title out, the places to accept, whether a remote job counts,
 * and the companies to leave out. Empty lists keep every job. The hard stops
 * of a fit rating are in `hard-stops.ts`. The record exists once the owner
 * first edits it; until then each list is empty.
 */
export const preferencesRecord = record('JobPreferences', {
  fields: {
    id: 'string',
    titleWords: words,
    excludedWords: words,
    places: words,
    remote: 'boolean',
    leftOut: words,
    ...hardStopFields,
    ...careerDirectionFields,
    updatedAt: 'string',
  },
  groups: [organizationGroup.ofScope],
});
export type Preferences = RowOf<typeof preferencesRecord>;

/**
 * A job. `source` says where it came from: the hourly pull, a link the owner
 * pasted, or fields the owner typed. `foundBy` names the source past the
 * watched companies that found it, or '' for none: the board catalog,
 * Hacker News or X (`contract/sources.ts`). It came after the first release
 * as an optional field, so an installed build still reads the job: a
 * catalog job as `pull`, a job of Hacker News or X as `link`. A job of
 * Hacker News or X without a board link has the key `hn:<comment ID>` or
 * `x:<post ID>`. `postingKey` names the posting on its
 * board as `<board>:<board name>:<posting ID>`, or '' for a typed job, so a
 * second pull updates the same job. `companyId` names the watched company of
 * a pulled job. `listed` is false once the posting leaves its board. The
 * posting is plain text: the server turns the HTML of a board into text. A
 * job added from a link is `reading` until the server has read the posting,
 * and `failed` with a problem when it could not. The posting details and
 * the application are in `applications.ts`.
 */
export const jobRecord = record('Job', {
  fields: {
    id: 'string',
    company: companyName,
    title: text({ max: jobsLimits.title }),
    place: text({ max: jobsLimits.place }),
    posting: text({ max: jobsLimits.posting }),
    url: link,
    source: oneOf('pull', 'link', 'typed'),
    foundBy: optional(oneOf('', ...sourceIds)),
    postingKey: 'string',
    companyId: 'string',
    stage,
    listed: 'boolean',
    repostCount: optional('integer'),
    readState: oneOf('done', 'reading', 'failed'),
    readProblem: problem,
    foundAt: 'string',
    updatedAt: 'string',
    ...postingFields,
    ...applicationFields,
    ...promptAlertsField,
  },
  groups: [organizationGroup.ofScope],
});
export type Job = RowOf<typeof jobRecord>;

/** The ID of the one pull record of an organization. */
export const pullId = 'pull';

/**
 * The state of the pull of job boards. `running` is true from the moment a
 * pull is asked for until it has read each board. `startedAt` and
 * `finishedAt` are '' before the first pull. A company whose `lastReadAt`
 * is before `startedAt` is still waiting while a pull runs.
 */
export const pullRecord = record('JobPull', {
  fields: {
    id: 'string',
    running: 'boolean',
    startedAt: 'string',
    finishedAt: 'string',
  },
  groups: [organizationGroup.ofScope],
});
export type Pull = RowOf<typeof pullRecord>;

/** The states of a fit rating. A job with no fit record has no rating. */
export const fitStates = ['rating', 'rated', 'failed'] as const;

/** What a fit rating says to do. */
export const recommendations = ['Apply', 'Maybe', 'Skip'] as const;
export type Recommendation = (typeof recommendations)[number];

const fitLine = text({ max: jobsLimits.fitLine });

/** Fit rating of one job, written only by the server from the posting, bank, and preferences. */
export const fitRecord = record('Fit', {
  fields: {
    id: 'string',
    state: oneOf(...fitStates),
    problem: oneOf(...fitProblems),
    score: 'integer',
    recommendation: oneOf('', ...recommendations),
    summary: text({ max: jobsLimits.fitSummary }),
    strengths: list(shape({ text: fitLine, factIds: list('string') })),
    gaps: list(fitLine),
    technologies: optional(
      list(shape({ key: 'string', name: 'string', count: 'integer', projectIds: list('string') })),
    ),
    ...fitCheckFields,
    bankVersion: 'string',
    requestedAt: 'string',
    ratedAt: 'string',
  },
  groups: [organizationGroup.ofScope],
});
export type Fit = RowOf<typeof fitRecord>;

/** The ID of the one model status record of an organization. */
export const fitStatusId = 'fit';

/**
 * Whether the studio's model is connected, so a screen offers a rating only
 * when one can run. The server checks it every minute and at each rating.
 */
export const fitStatusRecord = record('FitStatus', {
  fields: { id: 'string', connected: 'boolean', checkedAt: 'string' },
  groups: [organizationGroup.ofScope],
});
export type FitStatus = RowOf<typeof fitStatusRecord>;

/**
 * Watches a company. The screen passes the board link as `boardOf` in
 * `boards.ts` writes it, and the server refuses a link on a board it cannot
 * read. The server then reads the new board at once.
 */
export const addCompany = command('jobs/add-company', {
  input: { id: 'new-id', name: companyName, boardUrl: link, at: 'now' },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Changes the name or the board link of a watched company. A new link reads the board again. */
export const editCompany = command('jobs/edit-company', {
  input: { id: 'string', name: optional(companyName), boardUrl: optional(link), at: 'now' },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Stops watching a company. The jobs it gave stay, since the owner may have applied. */
export const removeCompany = command('jobs/remove-company', {
  input: { id: 'string' },
  waits: 'local',
  access: 'organization',
  refuses: [],
});

/**
 * Changes the lists and the hard stops of the preferences that the input
 * names. A field left out keeps its value.
 */
export const editPreferences = command('jobs/edit-preferences', {
  input: {
    titleWords: optional(words),
    excludedWords: optional(words),
    places: optional(words),
    remote: 'boolean?',
    leftOut: optional(words),
    ...hardStopFields,
    ...careerDirectionFields,
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
});

/**
 * Asks the server to read the board of each watched company now. It waits
 * for the server, so the screen shows the pull as running only once it is.
 * A pull that runs already is not started twice.
 */
export const pullNow = command('jobs/pull-now', {
  input: { at: 'now' },
  waits: 'server',
  access: 'organization',
  refuses: [],
});

/** Adds a job at Found. Jobs reads supported postings and otherwise keeps the typed fields.
 * The optional readUrl identifies the provider posting when url points to the employer. */
export const addJob = command('jobs/add-job', {
  input: {
    id: 'new-id',
    url: link,
    readUrl: optional(link),
    matchByName: optional('boolean'),
    screenedKey: optional(text({ max: 300 })),
    read: 'boolean',
    company: optional(companyName),
    title: optional(text({ max: jobsLimits.title })),
    place: optional(text({ max: jobsLimits.place })),
    posting: optional(text({ max: jobsLimits.posting })),
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Changes the fields of a job that the owner added. A pulled job takes its fields from its board. */
export const editJob = command('jobs/edit-job', {
  input: {
    id: 'string',
    company: optional(companyName),
    title: optional(text({ max: jobsLimits.title })),
    place: optional(text({ max: jobsLimits.place })),
    posting: optional(text({ max: jobsLimits.posting })),
    url: optional(link),
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Sets the stage of a job, and keeps it in its history. A later pull never changes it. */
export const setStage = command('jobs/set-stage', {
  input: { id: 'string', stage, at: 'now' },
  waits: 'local',
  access: 'organization',
  refuses: [],
});

/** Deletes a job. The server remembers its posting, so a later pull does not add it again. */
export const deleteJob = command('jobs/delete-job', {
  input: { id: 'string' },
  waits: 'local',
  access: 'organization',
  refuses: [],
});

/**
 * Asks the server to rate a job against the bank, or to rate it again. It
 * waits for the server, which marks the rating as running and rates the job
 * after the commit. The model call never runs inside the command.
 */
export const rateJob = command('jobs/rate-job', {
  input: { id: 'string', at: 'now' },
  waits: 'server',
  access: 'organization',
  refuses: [],
});

/** Reads the one posting of a job that the owner added from a link. */
export const readPostingJob = job('jobs/read-posting', {
  payload: { jobId: 'string', readUrl: optional(link) },
});

export const jobsContract = defineContract('jobs', {
  records: [
    watchedCompanyRecord,
    preferencesRecord,
    jobRecord,
    pullRecord,
    fitRecord,
    fitStatusRecord,
    resumeRecord,
    linkedinRecord,
    interviewPrepRecord,
    contactRecord,
    sourceRecord,
    triageDigestRecord,
    boardSummaryRecord,
    boardIndexRecord,
  ],
  commands: [
    addCompany,
    editCompany,
    removeCompany,
    editPreferences,
    pullNow,
    indexDirectory,
    addJob,
    editJob,
    setStage,
    deleteJob,
    rateJob,
    writeResume,
    editResume,
    saveResumeSnapshot,
    writeLinkedIn,
    editLinkedIn,
    writeInterviewPrep,
    editApplication,
    addContact,
    editContact,
    removeContact,
    setSource,
  ],
  loads: [],
  jobs: [
    pullBoardsJob,
    indexDirectoryBoardsJob,
    readPostingJob,
    rateJobJob,
    rateNewJobsJob,
    checkModelJob,
    writeResumeJob,
    writeLinkedInJob,
    writeInterviewPrepJob,
    readCatalogJob,
    readHackerNewsJob,
    readXJob,
  ],
  routes: [readBoardOpenings, searchBoardOpenings, readPublicResume],
});
