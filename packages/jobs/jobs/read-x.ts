import * as Boards from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as Preferences from '@repo/jobs/contract/preferences';
import type { PreferenceLists } from '@repo/jobs/contract/preferences';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import * as PromptRules from '@repo/jobs/contract/prompt-rules';
import * as Sources from '@repo/jobs/contract/sources';
import * as Discovered from '@repo/jobs/jobs/discovered';
import type { Found } from '@repo/jobs/jobs/discovered';
import * as BoardSummaries from '@repo/jobs/repo/board-summaries';
import * as JobsModule from '@repo/jobs/repo/jobs';
import * as SourcesModule from '@repo/jobs/repo/sources';
import * as CatalogModule from '@repo/jobs/service/catalog';
import * as HtmlText from '@repo/jobs/service/html-text';
import * as JobBoardsModule from '@repo/jobs/service/job-boards';
import * as Publication from '@repo/jobs/service/publication.server';
import * as XPostsModule from '@repo/jobs/service/x-posts';
import type { XPost } from '@repo/jobs/service/x-posts';
import * as DatabaseModule from '@repo/sync/service/database';
import * as Jobs3 from '@repo/sync/service/jobs';
import { Cause, Effect, Result } from 'effect';

/**
 * The read of hiring posts on X, four times a day. X bills each post it
 * returns, and the owner's cap is 50 posts a UTC day
 * (`sourceLimits.xReadsPerDay`). Before each search the read reserves its
 * share of the day in a commit, and asks X for no more than it reserved; the
 * count after the search is the posts X returned. A search that fails keeps
 * its reservation, since X may have billed it, so the cap holds across runs,
 * retries and failures. `since_id` asks only for posts after the newest one
 * read. A post that links to a posting on Greenhouse, Lever or Ashby becomes
 * that posting, read through the job boards; any other post becomes a job of
 * its own text, linked to the post. Without `X_BEARER_TOKEN` the source is
 * off and reads nothing.
 */

/** `since_id` must be within the seven days of the recent search; past six, the read starts over. */
const sinceIdFor = 6 * 24 * 60 * 60 * 1000;

/** The day of a time, as X's cap counts it: the UTC date. */
const dayOf = (at: Date) => at.toISOString().slice(0, 10);

/**
 * Reserves the posts of one search from the day's cap, in its own commit,
 * and answers how many it reserved: 0 when the day has fewer left than X's
 * least, and 0 when this run reserved before.
 */
function reserve(organizationId: string, key: string, at: Date) {
  return Effect.gen(function* () {
    const granted: number[] = [];
    yield* Publication.commitAsSystem(organizationId, key, (tx) =>
      Effect.gen(function* () {
        const row = yield* SourcesModule.findSource(tx, organizationId, 'x', at);
        const used = row.day === dayOf(at) ? row.dayReads : 0;
        const results = Sources.xResultsFor(used);
        granted.push(results);
        if (results === 0) {
          return [];
        }
        const saved = yield* SourcesModule.saveSource(tx, {
          ...row,
          available: true,
          day: dayOf(at),
          dayReads: used + results,
          updatedAt: at,
        });
        return [SourcesModule.sourceChange(saved)];
      }),
    );
    return granted[0] ?? 0;
  });
}

/** The first line of a post, without its links, as the title of its job. */
function titleOf(text: string): string {
  const first = text.split('\n').find((line) => line.trim() !== '') ?? text;
  return HtmlText.plainText(first.replaceAll(/https?:\/\/\S+/gu, ''), Jobs.jobsLimits.title)
    .replaceAll('\n', ' ')
    .trim();
}

/** The job of a post's own text, or undefined when the post does not suit the preferences. */
function foundOfPost(post: XPost, preferences: PreferenceLists): Found | undefined {
  const stealth = PromptRules.extractUnicodeStealth(post.text);
  const company = post.authorName || `@${post.username}`;
  const candidate = {
    title: stealth.cleaned,
    place: stealth.cleaned,
    company,
    remote: /\bremote\b/iu.test(stealth.cleaned),
  };
  if (!Preferences.suits(candidate, preferences)) {
    return undefined;
  }
  return {
    source: 'x',
    postingKey: `x:${post.id}`,
    company,
    title: titleOf(stealth.cleaned) || 'Hiring post',
    place: '',
    posting: `@${post.username} on X:\n\n${stealth.cleaned}`,
    url: XPostsModule.xPostUrl(post),
    postedAt: post.createdAt,
    closesAt: '',
    workplace: candidate.remote ? 'Remote' : '',
    employment: '',
    department: '',
    pay: '',
    ...(stealth.alerts.length > 0 ? { stealthAlerts: stealth.alerts } : {}),
  };
}

/** The first link of a post to one posting on a job board, or undefined. */
function postingLinkOf(post: XPost): Board | undefined {
  return post.links
    .map((link) => Boards.boardOf(link))
    .find((board) => board !== undefined && board.postingId !== '' && !board.eu);
}

/**
 * The job of one post: the posting it links to, read from its board, when
 * it suits the preferences; else the post's own text. A posting that cannot
 * be read falls back to the post.
 */
function foundOf(post: XPost, preferences: PreferenceLists, companyOf: (board: Board) => string) {
  return Effect.gen(function* () {
    const board = postingLinkOf(post);
    if (!board) {
      return foundOfPost(post, preferences);
    }
    const db = yield* DatabaseModule.Database;
    const boards = yield* JobBoardsModule.JobBoards;
    const read = yield* BoardSummaries.pacedBoardRead(
      db,
      board.provider,
      boards.readPosting(board),
    ).pipe(Effect.result);
    if (Result.isFailure(read)) {
      return foundOfPost(post, preferences);
    }
    const company = companyOf(board);
    if (!Preferences.suits({ ...read.success, company }, preferences)) {
      return null;
    }
    const found = Discovered.foundOfPosting(
      'x',
      board,
      company,
      read.success,
      Boards.boardUrlOf(board),
    );
    const stealth = PromptRules.extractUnicodeStealth(post.text);
    const stealthAlerts = PromptGuard.mergePromptAlerts(found.stealthAlerts, stealth.alerts);
    return {
      ...found,
      posting:
        `Shared by @${post.username} on X: ${XPostsModule.xPostUrl(post)}\n\n${found.posting}`.slice(
          0,
          Jobs.jobsLimits.posting,
        ),
      ...(stealthAlerts.length > 0 ? { stealthAlerts } : {}),
    };
  });
}

function readFor(organizationId: string, preferences: PreferenceLists, run: string) {
  return Effect.gen(function* () {
    const x = yield* XPostsModule.XPosts;
    const source = yield* Discovered.sourceOf(organizationId, 'x');
    const at = yield* Discovered.now;
    if (source.available !== x.configured) {
      yield* Discovered.commitSource(organizationId, 'x', `jobs/x:${run}:available`, (row) => ({
        ...row,
        available: x.configured,
      }));
    }
    const query = XPostsModule.xQueryOf(preferences.titleWords, preferences.excludedWords);
    if (!x.configured || !source.enabled || query === '') {
      return;
    }
    const results = yield* reserve(organizationId, `jobs/x:${run}:reserve`, at);
    if (results === 0) {
      return;
    }
    const recent = source.lastReadAt && at.getTime() - source.lastReadAt.getTime() < sinceIdFor;
    const search = yield* x.search(query, results, recent ? source.cursor : '').pipe(Effect.result);
    if (Result.isFailure(search)) {
      yield* Effect.logWarning(`X could not be read: ${search.failure.detail}`);
      yield* Discovered.commitSource(organizationId, 'x', `jobs/x:${run}:state`, (row) => ({
        ...row,
        lastReadAt: at,
        problem: search.failure.problem === 'no-answer' ? 'no-answer' : 'unreadable',
      }));
      return;
    }
    const posts = search.success.slice(0, results);
    const watched = yield* JobsModule.companiesOf(yield* DatabaseModule.Database, organizationId);
    const catalog = yield* CatalogModule.Catalog;
    const companyOf = (board: Board) =>
      watched.find(
        (company) => company.boardUrl.toLowerCase() === Boards.boardUrlOf(board).toLowerCase(),
      )?.name ||
      catalog.find((item) => item.key === `${board.provider}:${board.name.toLowerCase()}`)
        ?.company ||
      board.name;
    const found: Found[] = [];
    for (const post of posts) {
      const item = yield* foundOf(post, preferences, companyOf);
      if (item) {
        found.push(item);
      }
    }
    const added = yield* Discovered.commitFound(organizationId, `jobs/x:${run}`, found, at);
    // Post IDs grow with time; the largest marks where the next search starts.
    const newest = posts
      .map((post) => post.id)
      .toSorted((a, b) => b.length - a.length || (a < b ? 1 : -1))[0];
    yield* Discovered.commitSource(organizationId, 'x', `jobs/x:${run}:state`, (row) => ({
      ...row,
      // The reservation counted `results`; X billed only the posts it returned.
      dayReads: Math.max(0, row.dayReads - (results - posts.length)),
      cursor: newest ?? row.cursor,
      lastReadAt: at,
      problem: '',
    }));
    if (added > 0) {
      yield* Discovered.rateFound(organizationId, at, `x:${run}`);
    }
  });
}

/**
 * One read of X, for each organization with preferences: it writes whether
 * the server has X's key, and searches only with a title word.
 */
export const readX = Jobs3.defineJob(Sources.readXJob, (_payload, { jobId }) =>
  Effect.gen(function* () {
    for (const preferences of yield* SourcesModule.allPreferences(yield* DatabaseModule.Database)) {
      yield* readFor(preferences.organizationId, preferences, jobId).pipe(
        Effect.catchCause((cause) =>
          Cause.hasInterrupts(cause)
            ? Effect.failCause(cause)
            : Effect.logError('A read of X failed', cause),
        ),
      );
    }
  }),
);

/** The read of X, four times a day, each with its share of the day's 50 posts. */
export const readXOften = Jobs3.defineSchedule('jobs/read-x', {
  every: `${24 / Sources.sourceLimits.xRunsPerDay} hours`,
  job: readX,
  payload: {},
});
