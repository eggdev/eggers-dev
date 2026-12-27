import * as Boards from '@repo/jobs/contract/boards';
import type { Board, Provider } from '@repo/jobs/contract/boards';
import * as Command from '@repo/sync/contract/command';
import * as EngineGroups from '@repo/sync/contract/engine-groups';
import * as Fields from '@repo/sync/contract/fields';
import { job } from '@repo/sync/contract/job';
import * as Record2 from '@repo/sync/contract/record';
import type { RowOf } from '@repo/sync/contract/record';

/**
 * The sources that find jobs past the watched companies (decision 0013):
 * the board catalog, the Hacker News "Who is hiring?" thread, and hiring
 * posts on X. Each one keeps only the postings whose title holds one of the
 * owner's title words, so a source with no title words reads nothing. Each
 * source states its limit here.
 */

export const sourceIds = ['catalog', 'hn', 'x'] as const;
export type SourceId = (typeof sourceIds)[number];

/** The name of each source, as the watching screen shows it. */
export const sourceNames: globalThis.Record<SourceId, string> = {
  catalog: 'Board catalog',
  hn: 'Hacker News “Who is hiring?”',
  x: 'Hiring posts on X',
};

/** The short label of each source, as a job row shows it. */
export const sourceLabels: globalThis.Record<SourceId, string> = {
  catalog: 'Catalog',
  hn: 'HN',
  x: 'X',
};

export const sourceLimits = {
  /**
   * The most posts the X source reads in one UTC day. X bills about $0.005
   * for each post read, so this is the owner's hard cap on its cost.
   */
  xReadsPerDay: 50,
  /** How many times a day the X source reads, each time an equal share of the day's posts. */
  xRunsPerDay: 4,
  /** X's smallest and largest `max_results` of a recent search. */
  xLeastResults: 10,
  xMostResults: 100,
  /** The longest query of a recent search on the self-serve tiers. */
  xQueryLength: 512,
  /** How many catalog boards one run reads. One run is one alarm, within its subrequests. */
  catalogBoardsPerRun: 50,
  /** How many catalog runs a day: one each 10 minutes. */
  catalogRunsPerDay: 144,
} as const;

/** The most boards the catalog may hold and still be read once a day. */
export const catalogCapacity = sourceLimits.catalogBoardsPerRun * sourceLimits.catalogRunsPerDay;

/** The posts of X that one run asks for, from what the day has left, or 0 when it is under X's least. */
export function xResultsFor(readsToday: number): number {
  const left = sourceLimits.xReadsPerDay - readsToday;
  const share = Math.max(
    sourceLimits.xLeastResults,
    Math.floor(sourceLimits.xReadsPerDay / sourceLimits.xRunsPerDay),
  );
  const wanted = Math.min(left, share, sourceLimits.xMostResults);
  return wanted >= sourceLimits.xLeastResults ? wanted : 0;
}

/**
 * Why a source could not read: the source did not answer, or it sent
 * something the studio cannot read. '' is a read that worked.
 */
export const sourceProblems = ['', 'no-answer', 'unreadable'] as const;
export type SourceProblem = (typeof sourceProblems)[number];

/** The sentence of each problem of a source, for the screen. */
export const sourceProblemSentences: globalThis.Record<Exclude<SourceProblem, ''>, string> = {
  'no-answer': 'The source did not answer.',
  unreadable: 'The source sent something this studio cannot read.',
};

/**
 * One source, with its own ID, one of `sourceIds`. `enabled` is the owner's switch. `available`
 * is false when the server lacks what the source needs: X needs its bearer
 * token. `lastReadAt` is '' before the first read. `progress` and `total`
 * are the catalog boards read in the current day and the boards it holds.
 * `day` is the UTC day of `readsToday`, the posts of X read that day.
 */
export const sourceRecord = Record2.record('JobSource', {
  fields: {
    id: 'string',
    enabled: 'boolean',
    available: 'boolean',
    lastReadAt: 'string',
    problem: Fields.oneOf(...sourceProblems),
    progress: 'integer',
    total: 'integer',
    day: 'string',
    readsToday: 'integer',
    updatedAt: 'string',
  },
  groups: [EngineGroups.organizationGroup.ofScope],
});
export type Source = RowOf<typeof sourceRecord>;

/** A source as it is before its first read: on, with nothing read. */
export function blankSource(id: SourceId): Source & { readonly id: SourceId } {
  return {
    id,
    enabled: true,
    available: true,
    lastReadAt: '',
    problem: '',
    progress: 0,
    total: 0,
    day: '',
    readsToday: 0,
    updatedAt: '',
  };
}

const providers: ReadonlyArray<Provider> = ['greenhouse', 'lever', 'ashby'];

/**
 * The job board of a found job, so the owner can watch its company: the
 * board of its link, else the board its posting key names. Undefined for a
 * job with no board, such as a Hacker News comment with no board link.
 */
export function boardOfJob(found: {
  readonly url: string;
  readonly postingKey: string;
}): Board | undefined {
  const linked = Boards.boardOf(found.url);
  if (linked) {
    return { ...linked, postingId: '' };
  }
  const [first = '', second = '', third = ''] = found.postingKey.split(':');
  if (first === 'workday') {
    const site = Boards.workdaySiteOf(second);
    return site && Boards.workdayPostingPathOf(third)
      ? Boards.boardOf(`https://${site.host}/${site.site}`)
      : undefined;
  }
  const provider = providers.find((item) => item === first);
  if (!provider) {
    return undefined;
  }
  if (provider === 'lever' && second === 'eu' && third !== '') {
    return { provider, name: third, eu: true, postingId: '' };
  }
  return second === '' ? undefined : { provider, name: second, eu: false, postingId: '' };
}

/** Turns a source on or off. Turning Hacker News or X on reads it at once. */
export const setSource = Command.command('jobs/set-source', {
  input: { id: Fields.oneOf(...sourceIds), enabled: 'boolean', at: 'now' },
  waits: 'local',
  access: 'organization',
  refuses: [],
});

/** Reads the next batch of catalog boards, for each organization with title words. */
export const readCatalogJob = job('jobs/read-catalog', { payload: {} });

/** Reads the new top-level comments of this month's "Who is hiring?" thread. */
export const readHackerNewsJob = job('jobs/read-hn', { payload: {} });

/** Reads new hiring posts on X, within the day's cap. */
export const readXJob = job('jobs/read-x', { payload: {} });
