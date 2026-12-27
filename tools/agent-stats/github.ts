import * as AgentStats from '@repo/bank/contract/agent-stats';
import type {
  AgentKey,
  GithubAgent,
  GithubMonth,
  GithubStats,
} from '@repo/bank/contract/agent-stats';
import { Schema } from 'effect';

/*
 * GitHub attribution: the owner's commits that carry an agent's
 * `Co-Authored-By` trailer, and the owner's pull requests whose body carries
 * an agent's footer, counted by month with the search API. It counts every
 * repository the owner's `gh` sign-in can see, private ones too, and names
 * none of them.
 *
 * The search API has a tight secondary rate limit, so each query waits its
 * turn (`paced`), a refusal waits and tries again, and a cache keeps each
 * month that is complete: a daily run reads only the months still open.
 */

/** The search phrases of each agent. A commit or a pull request counts once, though it matches two phrases. */
const githubPhrases: Readonly<
  Record<
    AgentKey,
    { readonly commits: ReadonlyArray<string>; readonly pullRequests: ReadonlyArray<string> }
  >
> = {
  'claude-code': {
    commits: ['"co-authored-by: claude"'],
    pullRequests: ['"generated with claude code"'],
  },
  codex: {
    commits: ['"co-authored-by: codex"', '"co-authored-by: openai codex"'],
    pullRequests: [],
  },
  // Google Antigravity signs its commits `Co-Authored-By: Antigravity`. A
  // Gemini CLI trailer would be another product, so it does not count here.
  antigravity: {
    commits: ['"co-authored-by: antigravity"'],
    pullRequests: [],
  },
};

/** What one search answers: the number of matches, and the date of the first one in the order asked. */
type SearchAnswer = {
  readonly total: number;
  readonly first: string;
  /** GitHub timed out part of the search, so the total may be short. */
  readonly incomplete?: boolean;
};

/** One search of GitHub: commits or issues (pull requests), with the results oldest first when `oldest` is set. */
export type Search = (
  kind: 'commits' | 'issues',
  query: string,
  oldest: boolean,
) => Promise<SearchAnswer>;

/** A refusal of the search API's rate limit. */
export class RateLimitedError extends Error {
  override name = 'RateLimitedError';
}

/** The pause between two searches, the first wait after a refusal, and the tries of one search. */
const searchPacing = { gapMs: 7000, backoffMs: 60_000, tries: 4 } as const;

/**
 * A search that waits `gapMs` after the last one, and on a refusal of the
 * rate limit waits `backoffMs`, twice as long each time, before it tries
 * again. After `tries` refusals it stops with the refusal.
 */
export function paced(
  search: Search,
  clock: { readonly now: () => number; readonly sleep: (ms: number) => Promise<void> },
  pacing: {
    readonly gapMs: number;
    readonly backoffMs: number;
    readonly tries: number;
  } = searchPacing,
): Search & { readonly calls: () => number } {
  let last = Number.NEGATIVE_INFINITY;
  let calls = 0;
  const run: Search = async (kind, query, oldest) => {
    for (let attempt = 1; ; attempt += 1) {
      const wait = last + pacing.gapMs - clock.now();
      if (wait > 0) {
        await clock.sleep(wait);
      }
      last = clock.now();
      calls += 1;
      try {
        return await search(kind, query, oldest);
      } catch (error) {
        if (!(error instanceof RateLimitedError) || attempt >= pacing.tries) {
          throw error;
        }
        await clock.sleep(pacing.backoffMs * 2 ** (attempt - 1));
      }
    }
  };
  return Object.assign(run, { calls: () => calls });
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The date of the first item of a search answer: a commit's author date, or an issue's creation. */
function firstDateOf(items: unknown): string {
  const [item]: ReadonlyArray<unknown> = Array.isArray(items) ? items : [];
  if (!isRecord(item)) {
    return '';
  }
  const commit = isRecord(item['commit']) ? item['commit'] : {};
  const author = isRecord(commit['author']) ? commit['author'] : {};
  const date = typeof author['date'] === 'string' ? author['date'] : item['created_at'];
  return typeof date === 'string' ? date.slice(0, 10) : '';
}

/**
 * Whether a refusal of the search API is its rate limit, which waits and
 * tries again. Another 403, such as a SAML sign-in an organization asks for,
 * is an error.
 */
export const isRateLimit = (text: string) => /rate limit|HTTP 429/iu.test(text);

/** The search of `gh api`, with the owner's own `gh` sign-in. A refusal of the rate limit throws `RateLimitedError`. */
export const ghSearch: Search = async (kind, query, oldest) => {
  const sort = kind === 'commits' ? 'author-date' : 'created';
  const args = ['api', '-X', 'GET', `search/${kind}`, '-f', `q=${query}`, '-f', 'per_page=1'];
  if (oldest) {
    args.push('-f', `sort=${sort}`, '-f', 'order=asc');
  }
  const child = Bun.spawn(['gh', ...args], { stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (code !== 0) {
    if (isRateLimit(`${err}${out}`)) {
      throw new RateLimitedError(`GitHub refused a search: ${err.trim()}`);
    }
    throw new Error(`gh api search/${kind} failed: ${err.trim()}`);
  }
  const answer: unknown = JSON.parse(out);
  if (!isRecord(answer) || typeof answer['total_count'] !== 'number') {
    throw new Error(`gh api search/${kind} gave no total_count.`);
  }
  return {
    total: answer['total_count'],
    first: firstDateOf(answer['items']),
    incomplete: answer['incomplete_results'] === true,
  };
};

/** The cache of the searches: per query, its first day and each month read. */
const githubCache = Schema.Struct({
  version: Schema.Literal(1),
  queries: Schema.Record(
    Schema.String,
    Schema.Struct({
      first: Schema.String,
      months: Schema.Record(
        Schema.String,
        Schema.Struct({
          count: Schema.Number,
          readAt: Schema.String,
          incomplete: Schema.optionalKey(Schema.Boolean),
        }),
      ),
    }),
  ),
});
export type GithubCache = typeof githubCache.Type;
export const isGithubCache = Schema.is(githubCache);

export const emptyGithubCache: GithubCache = { version: 1, queries: {} };

/** How long after its end a month may still change: a late push, or the search index catching up. */
const openDaysAfterMonth = 3;

/** Whether a month read at `readAt` is complete, so no run reads it again. */
export function monthComplete(month: string, readAt: string): boolean {
  const [year, number] = month.split('-').map(Number);
  const end = Date.UTC(year ?? 0, number ?? 0, 1);
  return Date.parse(readAt) >= end + openDaysAfterMonth * 86_400_000;
}

/** Each month from `first` to `last`, as `YYYY-MM`. */
function monthsBetween(first: string, last: string): ReadonlyArray<string> {
  const months: string[] = [];
  let [year, month] = first.split('-').map(Number);
  for (let guard = 0; guard < 600; guard += 1) {
    const name = `${String(year)}-${String(month).padStart(2, '0')}`;
    if (name > last) {
      break;
    }
    months.push(name);
    month = (month ?? 1) + 1;
    if (month > 12) {
      month = 1;
      year = (year ?? 0) + 1;
    }
  }
  return months;
}

/** The last day of a month, as `YYYY-MM-DD`. */
const lastDayOf = (month: string) => {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year ?? 0, number ?? 0, 0)).toISOString().slice(0, 10);
};

type QueryCache = GithubCache['queries'][string];

/**
 * The counts of one query by month. The first match comes from one search,
 * oldest first, kept once found. Then each month from it to now is one
 * search, unless the cache holds it complete.
 */
async function countByMonth(
  search: Search,
  kind: 'commits' | 'issues',
  base: string,
  dateField: string,
  cached: QueryCache | undefined,
  asOf: string,
): Promise<QueryCache> {
  const oldest = cached?.first ? null : await search(kind, base, true);
  const first = oldest ? oldest.first : (cached?.first ?? '');
  if (first === '') {
    return { first: '', months: {} };
  }
  const months: Record<string, { count: number; readAt: string; incomplete?: boolean }> = {
    ...cached?.months,
  };
  for (const month of monthsBetween(first.slice(0, 7), asOf.slice(0, 7))) {
    const kept = months[month];
    // A month whose search GitHub cut short is read again, never kept as complete.
    if (kept && !kept.incomplete && monthComplete(month, kept.readAt)) {
      continue;
    }
    const range = `${dateField}:${month}-01..${lastDayOf(month)}`;
    const { total, incomplete } = await search(kind, `${base} ${range}`, false);
    months[month] = incomplete
      ? { count: total, readAt: asOf, incomplete }
      : { count: total, readAt: asOf };
  }
  return { first, months };
}

/** The query of an agent's commits or pull requests, by the owner. */
export function queryOf(
  login: string,
  kind: 'commits' | 'pullRequests',
  phrases: ReadonlyArray<string>,
) {
  const words = phrases.join(' OR ');
  return kind === 'commits' ? `author:${login} ${words}` : `is:pr author:${login} ${words} in:body`;
}

/**
 * The GitHub attribution of each agent as of `asOf`, and the cache to keep.
 * The cache is keyed by the query, so a changed phrase reads its months
 * afresh. An agent with no commit and no pull request is left out.
 */
export async function readGithub(
  search: Search,
  login: string,
  asOf: string,
  cache: GithubCache = emptyGithubCache,
): Promise<{ readonly stats: GithubStats; readonly cache: GithubCache }> {
  const queries: Record<string, QueryCache> = {};
  const agents: GithubAgent[] = [];
  for (const agent of AgentStats.agentKeys) {
    const phrases = githubPhrases[agent];
    const none: QueryCache = { first: '', months: {} };
    const counted: Record<'commits' | 'pullRequests', QueryCache> = {
      commits: none,
      pullRequests: none,
    };
    for (const kind of ['commits', 'pullRequests'] as const) {
      if (phrases[kind].length === 0) {
        continue;
      }
      const query = queryOf(login, kind, phrases[kind]);
      const result = await countByMonth(
        search,
        kind === 'commits' ? 'commits' : 'issues',
        query,
        kind === 'commits' ? 'author-date' : 'created',
        cache.queries[query],
        asOf,
      );
      queries[query] = result;
      counted[kind] = result;
    }
    const names = [
      ...new Set([
        ...Object.keys(counted.commits.months),
        ...Object.keys(counted.pullRequests.months),
      ]),
    ].toSorted();
    const months: GithubMonth[] = names
      .map((month) => ({
        month,
        commits: counted.commits.months[month]?.count ?? 0,
        pullRequests: counted.pullRequests.months[month]?.count ?? 0,
      }))
      .filter((entry) => entry.commits + entry.pullRequests > 0);
    const commits = months.reduce((sum, entry) => sum + entry.commits, 0);
    const pullRequests = months.reduce((sum, entry) => sum + entry.pullRequests, 0);
    if (commits + pullRequests > 0) {
      agents.push({
        agent,
        commits,
        pullRequests,
        firstCommit: commits > 0 ? counted.commits.first : '',
        firstPullRequest: pullRequests > 0 ? counted.pullRequests.first : '',
        months,
      });
    }
  }
  return { stats: { asOf, agents }, cache: { version: 1, queries } };
}
