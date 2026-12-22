import type { HnComment } from '@repo/jobs/service/hn-comments';
import * as JobBoards from '@repo/jobs/service/job-boards';
import { BoardUnread } from '@repo/jobs/types/board-unread';
import { Context, Effect, Layer, Option, Schema } from 'effect';

/**
 * Hacker News, through the free public Algolia Hacker News Search API, which
 * needs no key: the latest "Ask HN: Who is hiring?" thread of the account
 * `whoishiring`, and its new top-level comments. The Test Layer in
 * `testing/` answers from invented threads, so no test calls the network.
 *
 * - `GET hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring`
 *   gives the account's latest stories, each with `objectID`, `title` and
 *   `created_at_i`. The account posts three a month; the thread is the one
 *   whose title starts "Ask HN: Who is hiring?".
 * - `GET .../search_by_date?tags=comment,story_<ID>&numericFilters=created_at_i><time>`
 *   gives the comments of the thread after a time, newest first, up to 1000 a
 *   page. Each has `objectID`, `author`, `comment_text` (HTML),
 *   `created_at_i` and `parent_id`; a top-level comment's parent is the story.
 */

/** A "Who is hiring?" thread: its story ID and when it went up, in seconds. */
export type HnThread = { readonly id: string; readonly createdAt: number };

export class HackerNews extends Context.Service<
  HackerNews,
  {
    /** The latest "Who is hiring?" thread, or undefined when the account has none. */
    readonly latestThread: Effect.Effect<HnThread | undefined, BoardUnread>;
    /** The top-level comments of a thread posted after `after`, in seconds, oldest first. */
    readonly comments: (
      thread: HnThread,
      after: number,
    ) => Effect.Effect<ReadonlyArray<HnComment>, BoardUnread>;
  }
>()('jobs/HackerNews') {}

const api = 'https://hn.algolia.com/api/v1/search_by_date';
/** Comments a page asks for: Algolia's most. */
const perPage = 1000;
/** Pages one read takes at most. A thread holds a few hundred top-level comments. */
const mostPages = 3;
/**
 * How long the search may take to answer. It often takes 8 to 17 seconds,
 * past the 10 of a job board, and an alarm has minutes for it.
 */
const answerWithin = '30 seconds';

const stories = Schema.Struct({
  hits: Schema.Array(
    Schema.Struct({
      objectID: Schema.String,
      title: Schema.optionalKey(Schema.NullOr(Schema.String)),
      created_at_i: Schema.Number,
    }),
  ),
});

const commentPage = Schema.Struct({
  hits: Schema.Array(
    Schema.Struct({
      objectID: Schema.String,
      author: Schema.optionalKey(Schema.NullOr(Schema.String)),
      comment_text: Schema.optionalKey(Schema.NullOr(Schema.String)),
      created_at_i: Schema.Number,
      parent_id: Schema.optionalKey(Schema.NullOr(Schema.Number)),
    }),
  ),
  nbPages: Schema.Number,
});

/** The latest "Who is hiring?" thread among the stories that the API sent, or undefined. */
export function threadOf(json: unknown): HnThread | undefined | null {
  return Option.match(Schema.decodeUnknownOption(stories)(json), {
    onNone: () => null,
    onSome: (value) => {
      const hit = value.hits
        .filter((item) => (item.title ?? '').startsWith('Ask HN: Who is hiring?'))
        .toSorted((a, b) => b.created_at_i - a.created_at_i)[0];
      return hit ? { id: hit.objectID, createdAt: hit.created_at_i } : undefined;
    },
  });
}

/** The top-level comments of one page, with text, and the count of pages, or null when it is not the API's shape. */
export function commentsOf(thread: HnThread, json: unknown) {
  return Option.match(Schema.decodeUnknownOption(commentPage)(json), {
    onNone: () => null,
    onSome: (value) => ({
      pages: value.nbPages,
      comments: value.hits
        .filter((hit) => String(hit.parent_id) === thread.id && (hit.comment_text ?? '') !== '')
        .map((hit): HnComment => ({
          id: hit.objectID,
          author: hit.author ?? '',
          html: hit.comment_text ?? '',
          createdAt: hit.created_at_i,
        })),
    }),
  });
}

const unreadable = (detail: string) =>
  Effect.fail(new BoardUnread({ problem: 'unreadable', detail }));

export const HackerNewsLive = Layer.succeed(HackerNews)({
  latestThread: JobBoards.readJson(
    `${api}?tags=story,author_whoishiring&hitsPerPage=10`,
    {},
    answerWithin,
  ).pipe(
    Effect.flatMap((json) => {
      const thread = threadOf(json);
      return thread === null ? unreadable('Hacker News sent no stories.') : Effect.succeed(thread);
    }),
  ),
  comments: (thread, after) =>
    Effect.gen(function* () {
      const found: HnComment[] = [];
      for (let page = 0; page < mostPages; page += 1) {
        const url = `${api}?tags=comment,story_${thread.id}&numericFilters=created_at_i>${Math.floor(after)}&hitsPerPage=${perPage}&page=${page}`;
        const read = commentsOf(thread, yield* JobBoards.readJson(url, {}, answerWithin));
        if (read === null) {
          return yield* unreadable('Hacker News sent comments in another shape.');
        }
        found.push(...read.comments);
        if (page + 1 >= read.pages) {
          break;
        }
      }
      return found.toSorted((a, b) => a.createdAt - b.createdAt);
    }),
});
