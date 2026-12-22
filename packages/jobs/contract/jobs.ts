import * as Applications from '@repo/jobs/contract/applications';
import * as ApplyGuide from '@repo/jobs/contract/apply-guide';
import * as BoardIndex from '@repo/jobs/contract/board-index';
import * as BoardOpenings from '@repo/jobs/contract/board-openings';
import * as BoardSearch from '@repo/jobs/contract/board-search';
import * as BoardSummaries from '@repo/jobs/contract/board-summaries';
import * as CareerDirection from '@repo/jobs/contract/career-direction';
import * as FitChecks from '@repo/jobs/contract/fit-checks';
import * as FitJobs from '@repo/jobs/contract/fit-jobs';
import * as HardStops from '@repo/jobs/contract/hard-stops';
import * as InterviewPrep from '@repo/jobs/contract/interview-prep';
import * as Linkedin from '@repo/jobs/contract/linkedin';
import * as Problems from '@repo/jobs/contract/problems';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import * as PublicResume from '@repo/jobs/contract/public-resume';
import * as QueryRoutes from '@repo/jobs/contract/query-routes';
import * as Resume from '@repo/jobs/contract/resume';
import * as ServerGroup from '@repo/jobs/contract/server-group';
import * as Sources from '@repo/jobs/contract/sources';
import * as StudioPulse from '@repo/jobs/contract/studio-pulse';
import * as TriageDigest from '@repo/jobs/contract/triage-digest';
import * as Command from '@repo/sync/contract/command';
import * as Define from '@repo/sync/contract/define';
import * as EngineGroups from '@repo/sync/contract/engine-groups';
import * as Fields from '@repo/sync/contract/fields';
import { job } from '@repo/sync/contract/job';
import * as Record from '@repo/sync/contract/record';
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

export const { jobsServerGroup } = ServerGroup;

const companyName = Fields.text({ max: jobsLimits.company });
const link = Fields.text({ max: jobsLimits.link });
const words = Fields.list(Fields.text({ max: jobsLimits.word }));
const stage = Fields.oneOf(...Applications.stages);
const problem = Fields.oneOf(...readProblems);

/** A watched company: its board link (`boards.ts`) and last pull health/counts. */
export const watchedCompanyRecord = Record.record('WatchedCompany', {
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
  groups: [EngineGroups.organizationGroup.ofScope],
});
export type WatchedCompany = RowOf<typeof watchedCompanyRecord>;

/** The ID of the one preferences record of an organization. */
export const preferencesId = 'preferences';

/** What the owner looks for: title filters, places, remote, excluded companies, and hard stops. */
export const preferencesRecord = Record.record('JobPreferences', {
  fields: {
    id: 'string',
    titleWords: words,
    excludedWords: words,
    places: words,
    remote: 'boolean',
    leftOut: words,
    ...HardStops.hardStopFields,
    ...CareerDirection.careerDirectionFields,
    updatedAt: 'string',
  },
  groups: [EngineGroups.organizationGroup.ofScope],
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
export const jobRecord = Record.record('Job', {
  fields: {
    id: 'string',
    company: companyName,
    title: Fields.text({ max: jobsLimits.title }),
    place: Fields.text({ max: jobsLimits.place }),
    posting: Fields.text({ max: jobsLimits.posting }),
    url: link,
    source: Fields.oneOf('pull', 'link', 'typed'),
    foundBy: Fields.optional(Fields.oneOf('', ...Sources.sourceIds)),
    postingKey: 'string',
    companyId: 'string',
    stage,
    listed: 'boolean',
    repostCount: Fields.optional('integer'),
    readState: Fields.oneOf('done', 'reading', 'failed'),
    readProblem: problem,
    foundAt: 'string',
    updatedAt: 'string',
    ...Applications.postingFields,
    ...Applications.applicationFields,
    ...PromptGuard.promptAlertsField,
  },
  groups: [jobsServerGroup.ofScope],
});
export type Job = RowOf<typeof jobRecord>;

/** The states of a fit rating. A job with no fit record has no rating. */
export const fitStates = ['rating', 'rated', 'failed'] as const;

/** What a fit rating says to do. */
export const recommendations = ['Apply', 'Maybe', 'Skip'] as const;
export type Recommendation = (typeof recommendations)[number];

const fitLine = Fields.text({ max: jobsLimits.fitLine });

/** Fit rating of one job, written only by the server from the posting, bank, and preferences. */
export const fitRecord = Record.record('Fit', {
  fields: {
    id: 'string',
    state: Fields.oneOf(...fitStates),
    problem: Fields.oneOf(...Problems.fitProblems),
    score: 'integer',
    recommendation: Fields.oneOf('', ...recommendations),
    summary: Fields.text({ max: jobsLimits.fitSummary }),
    strengths: Fields.list(Fields.shape({ text: fitLine, factIds: Fields.list('string') })),
    gaps: Fields.list(fitLine),
    technologies: Fields.optional(
      Fields.list(
        Fields.shape({
          key: 'string',
          name: 'string',
          count: 'integer',
          projectIds: Fields.list('string'),
        }),
      ),
    ),
    ...FitChecks.fitCheckFields,
    bankVersion: 'string',
    requestedAt: 'string',
    ratedAt: 'string',
  },
  groups: [jobsServerGroup.ofScope],
});
export type Fit = RowOf<typeof fitRecord>;

/**
 * Watches a company. The screen passes the board link as `boardOf` in
 * `boards.ts` writes it, and the server refuses a link on a board it cannot
 * read. The server then reads the new board at once.
 */
export const addCompany = Command.command('jobs/add-company', {
  input: { id: 'new-id', name: companyName, boardUrl: link, at: 'now' },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Changes the name or the board link of a watched company. A new link reads the board again. */
export const editCompany = Command.command('jobs/edit-company', {
  input: {
    id: 'string',
    name: Fields.optional(companyName),
    boardUrl: Fields.optional(link),
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Stops watching a company. The jobs it gave stay, since the owner may have applied. */
export const removeCompany = Command.command('jobs/remove-company', {
  input: { id: 'string' },
  waits: 'local',
  access: 'organization',
  refuses: [],
});

/**
 * Changes the lists and the hard stops of the preferences that the input
 * names. A field left out keeps its value.
 */
export const editPreferences = Command.command('jobs/edit-preferences', {
  input: {
    titleWords: Fields.optional(words),
    excludedWords: Fields.optional(words),
    places: Fields.optional(words),
    remote: 'boolean?',
    leftOut: Fields.optional(words),
    ...HardStops.hardStopFields,
    ...CareerDirection.careerDirectionFields,
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Adds a job at Found. Jobs reads supported postings and otherwise keeps the typed fields.
 * The optional readUrl identifies the provider posting when url points to the employer. */
export const addJob = Command.command('jobs/add-job', {
  input: {
    id: 'new-id',
    url: link,
    readUrl: Fields.optional(link),
    matchByName: Fields.optional('boolean'),
    screenedKey: Fields.optional(Fields.text({ max: 300 })),
    read: 'boolean',
    company: Fields.optional(companyName),
    title: Fields.optional(Fields.text({ max: jobsLimits.title })),
    place: Fields.optional(Fields.text({ max: jobsLimits.place })),
    posting: Fields.optional(Fields.text({ max: jobsLimits.posting })),
    at: 'now',
  },
  waits: 'server',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Changes the fields of a job that the owner added. A pulled job takes its fields from its board. */
export const editJob = Command.command('jobs/edit-job', {
  input: {
    id: 'string',
    company: Fields.optional(companyName),
    title: Fields.optional(Fields.text({ max: jobsLimits.title })),
    place: Fields.optional(Fields.text({ max: jobsLimits.place })),
    posting: Fields.optional(Fields.text({ max: jobsLimits.posting })),
    url: Fields.optional(link),
    at: 'now',
  },
  waits: 'server',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Sets the stage of a job, and keeps it in its history. A later pull never changes it. */
export const setStage = Command.command('jobs/set-stage', {
  input: { id: 'string', stage, at: 'now' },
  waits: 'server',
  access: 'organization',
  refuses: [],
});

/** Deletes a job. The server remembers its posting, so a later pull does not add it again. */
export const deleteJob = Command.command('jobs/delete-job', {
  input: { id: 'string' },
  waits: 'server',
  access: 'organization',
  refuses: [],
});

/** Reads the one posting of a job that the owner added from a link. */
export const readPostingJob = job('jobs/read-posting', {
  payload: { jobId: 'string', readUrl: Fields.optional(link) },
});

export const jobsContract = Define.defineContract('jobs', {
  records: [
    watchedCompanyRecord,
    preferencesRecord,
    jobRecord,
    BoardOpenings.pullRecord,
    fitRecord,
    FitJobs.fitStatusRecord,
    Resume.resumeRecord,
    Linkedin.linkedinRecord,
    InterviewPrep.interviewPrepRecord,
    Applications.contactRecord,
    Sources.sourceRecord,
    TriageDigest.triageDigestRecord,
    BoardSummaries.boardSummaryRecord,
    ApplyGuide.companyApplyGuideRecord,
    BoardIndex.boardIndexRecord,
    StudioPulse.studioPulseRecord,
  ],
  commands: [
    addCompany,
    editCompany,
    removeCompany,
    ApplyGuide.checkCompanyApply,
    editPreferences,
    BoardOpenings.pullNow,
    BoardIndex.indexDirectory,
    addJob,
    editJob,
    setStage,
    deleteJob,
    FitJobs.rateJob,
    Resume.writeResume,
    Resume.editResume,
    Resume.saveResumeSnapshot,
    Linkedin.writeLinkedIn,
    Linkedin.editLinkedIn,
    InterviewPrep.writeInterviewPrep,
    Applications.editApplication,
    Applications.addContact,
    Applications.editContact,
    Applications.removeContact,
    Sources.setSource,
  ],
  loads: [],
  jobs: [
    BoardOpenings.pullBoardsJob,
    BoardIndex.indexDirectoryBoardsJob,
    readPostingJob,
    ApplyGuide.checkApplyGuideJob,
    FitJobs.rateJobJob,
    FitJobs.rateNewJobsJob,
    FitJobs.checkModelJob,
    Resume.writeResumeJob,
    Linkedin.writeLinkedInJob,
    InterviewPrep.writeInterviewPrepJob,
    Sources.readCatalogJob,
    Sources.readHackerNewsJob,
    Sources.readXJob,
  ],
  routes: [
    BoardOpenings.readBoardOpenings,
    BoardSearch.searchBoardOpenings,
    PublicResume.readPublicResume,
    ...QueryRoutes.queryRoutes,
  ],
});
