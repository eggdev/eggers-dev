import { xSettings } from '@repo/jobs/config/x';
import * as Sources from '@repo/jobs/contract/sources';
import * as JobBoards from '@repo/jobs/service/job-boards';
import { BoardUnread } from '@repo/jobs/types/board-unread';
import { Context, Effect, Layer, Option, Redacted, Schema } from 'effect';

/**
 * Hiring posts on X, through the X API v2 recent search with the app's
 * bearer token: `GET api.x.com/2/tweets/search/recent`. It reads the last
 * seven days, `max_results` from 10 to 100, and `since_id` returns only the
 * posts after one already read. X bills each post it returns, so the X
 * source asks for no more than its daily cap leaves. Without
 * `X_BEARER_TOKEN` it is not configured and reads nothing. The Test Layer
 * in `testing/` answers from invented posts, so no test calls X.
 *
 * The answer has `data` (each post's `id`, `text`, `author_id`,
 * `created_at` and `entities.urls` with `expanded_url`), `includes.users`
 * (each author's `id`, `name` and `username`) and `meta.result_count`.
 */

/** One post, with its author and the links it holds, t.co links expanded. */
export type XPost = {
  readonly id: string;
  readonly text: string;
  readonly createdAt: string;
  readonly authorName: string;
  readonly username: string;
  readonly links: ReadonlyArray<string>;
};

export class XPosts extends Context.Service<
  XPosts,
  {
    /** Whether the server has the bearer token. Without it the source is off. */
    readonly configured: boolean;
    /** The posts of a search, newest first, at most `maxResults`, after `sinceId` when it is not ''. */
    readonly search: (
      query: string,
      maxResults: number,
      sinceId: string,
    ) => Effect.Effect<ReadonlyArray<XPost>, BoardUnread>;
  }
>()('jobs/XPosts') {}

/** The hiring words of the query, with the post kinds it leaves out. */
const hiringWords = '(hiring OR "we\'re hiring" OR "is hiring" OR "join us")';
const leftOutKinds = '-is:retweet -is:reply lang:en';

/** A word of the preferences as a term of the query: a phrase in quotes, never a quote inside. */
function term(word: string) {
  const clean = word.replaceAll('"', '').trim();
  return /[^\p{L}\p{N}]/u.test(clean) ? `"${clean}"` : clean;
}

const fits = (query: string) => query.length <= Sources.sourceLimits.xQueryLength;

/**
 * The query of a search from the preferences: any title word, a hiring
 * word, no retweet and no reply, in English, and none of the excluded
 * words. It drops the last words until it fits X's 512 characters, so the
 * first title words count most. It is '' when no title word is left.
 */
export function xQueryOf(
  titleWords: ReadonlyArray<string>,
  excludedWords: ReadonlyArray<string>,
): string {
  const titles = titleWords.map(term).filter((item) => item !== '' && item !== '""');
  const build = (count: number) =>
    `(${titles.slice(0, count).join(' OR ')}) ${hiringWords} ${leftOutKinds}`;
  let count = titles.length;
  while (count > 0 && !fits(build(count))) {
    count -= 1;
  }
  if (count === 0) {
    return '';
  }
  let query = build(count);
  for (const word of excludedWords.map(term).filter((item) => item !== '' && item !== '""')) {
    if (fits(`${query} -${word}`)) {
      query = `${query} -${word}`;
    }
  }
  return query;
}

const searchAnswer = Schema.Struct({
  data: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        id: Schema.String,
        text: Schema.String,
        author_id: Schema.optionalKey(Schema.String),
        created_at: Schema.optionalKey(Schema.String),
        entities: Schema.optionalKey(
          Schema.Struct({
            urls: Schema.optionalKey(
              Schema.Array(
                Schema.Struct({
                  expanded_url: Schema.optionalKey(Schema.String),
                  unwound_url: Schema.optionalKey(Schema.String),
                }),
              ),
            ),
          }),
        ),
      }),
    ),
  ),
  includes: Schema.optionalKey(
    Schema.Struct({
      users: Schema.optionalKey(
        Schema.Array(
          Schema.Struct({ id: Schema.String, name: Schema.String, username: Schema.String }),
        ),
      ),
    }),
  ),
});

/** The posts of an answer of the recent search, or undefined when it is not that shape. */
export function xPostsOf(json: unknown): ReadonlyArray<XPost> | undefined {
  return Option.getOrUndefined(
    Option.map(Schema.decodeUnknownOption(searchAnswer)(json), (answer) => {
      const users = new Map((answer.includes?.users ?? []).map((user) => [user.id, user]));
      return (answer.data ?? []).map((post): XPost => {
        const author = users.get(post.author_id ?? '');
        return {
          id: post.id,
          text: post.text,
          createdAt: post.created_at ?? '',
          authorName: author?.name ?? '',
          username: author?.username ?? '',
          links: (post.entities?.urls ?? [])
            .map((link) => link.unwound_url ?? link.expanded_url ?? '')
            .filter((link) => /^https?:\/\//iu.test(link)),
        };
      });
    }),
  );
}

/** The address of one post on X. */
export const xPostUrl = (post: Pick<XPost, 'id' | 'username'>) =>
  `https://x.com/${post.username || 'i'}/status/${post.id}`;

/** The address of a recent search. */
export function searchUrl(query: string, maxResults: number, sinceId: string): string {
  const parameters = new URLSearchParams({
    query,
    max_results: String(maxResults),
    'tweet.fields': 'created_at,author_id,entities',
    expansions: 'author_id',
    'user.fields': 'name,username',
  });
  if (sinceId !== '') {
    parameters.set('since_id', sinceId);
  }
  return `https://api.x.com/2/tweets/search/recent?${parameters.toString()}`;
}

/** X through its API, with the token from the Worker's secret, or not configured without it. */
export const XPostsLive = Layer.unwrap(
  xSettings.pipe(
    Effect.map(({ bearerToken }) => {
      const token = Option.isSome(bearerToken) ? Redacted.value(bearerToken.value).trim() : '';
      return Layer.succeed(XPosts)({
        configured: token !== '',
        search: (query, maxResults, sinceId) =>
          token === ''
            ? Effect.fail(new BoardUnread({ problem: 'unreadable', detail: 'X has no token.' }))
            : JobBoards.readJson(searchUrl(query, maxResults, sinceId), {
                authorization: `Bearer ${token}`,
              }).pipe(
                Effect.flatMap((json) => {
                  const posts = xPostsOf(json);
                  return posts
                    ? Effect.succeed(posts)
                    : Effect.fail(
                        new BoardUnread({ problem: 'unreadable', detail: 'X sent another shape.' }),
                      );
                }),
              ),
      });
    }),
  ),
);
