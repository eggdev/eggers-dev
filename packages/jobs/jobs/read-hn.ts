import * as Boards from '@repo/jobs/contract/boards';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as Preferences from '@repo/jobs/contract/preferences';
import type { PreferenceLists } from '@repo/jobs/contract/preferences';
import * as Sources from '@repo/jobs/contract/sources';
import * as Discovered from '@repo/jobs/jobs/discovered';
import type { Found } from '@repo/jobs/jobs/discovered';
import * as SourcesModule from '@repo/jobs/repo/sources';
import * as HackerNewsModule from '@repo/jobs/service/hacker-news';
import * as HnComments from '@repo/jobs/service/hn-comments';
import type { HnComment } from '@repo/jobs/service/hn-comments';
import * as PostingDetails from '@repo/jobs/service/posting-details';
import * as SyncDb from '@repo/sync/service/database';
import * as JobsModule from '@repo/sync/service/jobs';
import { Cause, Effect, Result } from 'effect';

/**
 * The read of the Hacker News "Who is hiring?" thread, once a day. Each read
 * takes the top-level comments posted since the last one it read, so a
 * comment is read once, and a new month's thread starts from its first. A
 * thread is read for 31 days after it went up. A comment becomes a job when
 * one of its titles suits the preferences, and the job links to the
 * comment. When the comment links to a posting on a job board, the job
 * takes that posting's key, so a pull or the catalog that finds it too
 * shows it once.
 */

/** How long a thread is read after it went up. */
const threadDays = 31;

/** The cursor of the source: the thread, and the time of the last comment read, in seconds. */
function cursorOf(cursor: string): { readonly thread: string; readonly after: number } {
  const [thread = '', after = '0'] = cursor.split(':');
  return { thread, after: Number(after) || 0 };
}

/**
 * The job that one comment gives, or undefined when none of its titles
 * suits the preferences. A comment that names no title is matched by its
 * whole first line.
 */
function foundOfComment(comment: HnComment, preferences: PreferenceLists): Found | undefined {
  const job = HnComments.hnJobOf(comment.html);
  const titles = job.titles.length > 0 ? job.titles : [job.head];
  const suited = titles.filter((title) =>
    Preferences.suits(
      { title, place: job.place, company: job.company, remote: job.remote },
      preferences,
    ),
  );
  if (suited.length === 0) {
    return undefined;
  }
  const board = Boards.boardOf(job.url);
  const contact = [job.url, job.email].filter(Boolean).join(' · ');
  return {
    source: 'hn',
    postingKey:
      board && board.postingId !== '' && !board.eu
        ? Boards.postingKeyOf(board, board.postingId)
        : `hn:${comment.id}`,
    company: job.company || comment.author,
    title: suited.join(', ').slice(0, Jobs.jobsLimits.title),
    place: job.place,
    posting: (contact ? `Apply: ${contact}\n\n${job.text}` : job.text).slice(
      0,
      Jobs.jobsLimits.posting,
    ),
    url: HnComments.hnCommentUrl(comment.id),
    postedAt: PostingDetails.timeOf(comment.createdAt * 1000),
    closesAt: '',
    workplace: job.workplace,
    employment: job.employment,
    department: '',
    pay: job.pay,
    ...(job.stealthAlerts?.length ? { stealthAlerts: job.stealthAlerts } : {}),
  };
}

function readFor(organizationId: string, preferences: PreferenceLists, run: string) {
  return Effect.gen(function* () {
    const source = yield* Discovered.sourceOf(organizationId, 'hn');
    if (!source.enabled) {
      return;
    }
    const hn = yield* HackerNewsModule.HackerNews;
    const at = yield* Discovered.now;
    const read = yield* Effect.gen(function* () {
      const thread = yield* hn.latestThread;
      if (!thread || at.getTime() / 1000 - thread.createdAt > threadDays * 24 * 60 * 60) {
        return { cursor: source.cursor, found: [] };
      }
      const last = cursorOf(source.cursor);
      const after = last.thread === thread.id ? last.after : 0;
      const comments = yield* hn.comments(thread, after);
      const newest = comments.at(-1)?.createdAt ?? after;
      return {
        cursor: `${thread.id}:${newest}`,
        found: comments
          .map((comment) => foundOfComment(comment, preferences))
          .filter((item): item is Found => item !== undefined),
      };
    }).pipe(Effect.result);
    if (Result.isFailure(read)) {
      yield* Effect.logWarning(`Hacker News could not be read: ${read.failure.detail}`);
      yield* Discovered.commitSource(organizationId, 'hn', `jobs/hn:${run}:state`, (row) => ({
        ...row,
        lastReadAt: at,
        problem: read.failure.problem === 'no-answer' ? 'no-answer' : 'unreadable',
      }));
      return;
    }
    const added = yield* Discovered.commitFound(
      organizationId,
      `jobs/hn:${run}`,
      read.success.found,
      at,
    );
    yield* Discovered.commitSource(organizationId, 'hn', `jobs/hn:${run}:state`, (row) => ({
      ...row,
      cursor: read.success.cursor,
      lastReadAt: at,
      problem: '',
    }));
    if (added > 0) {
      yield* Discovered.rateFound(organizationId, at, `hn:${run}`);
    }
  });
}

/** One read of Hacker News, for each organization whose preferences hold a title word. */
export const readHackerNews = JobsModule.defineJob(
  Sources.readHackerNewsJob,
  (_payload, { jobId }) =>
    Effect.gen(function* () {
      for (const preferences of yield* SourcesModule.organizationsWithTitleWords(
        yield* SyncDb.Database,
      )) {
        yield* readFor(preferences.organizationId, preferences, jobId).pipe(
          Effect.catchCause((cause) =>
            Cause.hasInterrupts(cause)
              ? Effect.failCause(cause)
              : Effect.logError('A read of Hacker News failed', cause),
          ),
        );
      }
    }),
);

/** The daily read of the thread: two requests a day, three at most in its first days. */
export const readHackerNewsDaily = JobsModule.defineSchedule('jobs/read-hn', {
  every: '1 day',
  job: readHackerNews,
  payload: {},
});
