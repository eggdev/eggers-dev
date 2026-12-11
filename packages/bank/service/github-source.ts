import { githubSettings } from '@repo/bank/config/github';
import type { GithubRepoRef } from '@repo/bank/contract/import-route';
import {
  detectManifestTechnologies,
  selectImportantPaths,
  summarizeTree,
} from '@repo/bank/service/github-manifest';
import type { GithubFileExcerpt } from '@repo/bank/service/github-manifest';
import { isGithubSecretPath, isSkippedTreePath } from '@repo/bank/service/github-secret-path';
import { GithubUnread } from '@repo/bank/types/github-unread';
import { Context, Effect, Layer, Option, Redacted, Schema } from 'effect';

/** Metadata of one GitHub repository, as returned by `GET /repos/{owner}/{repo}`. */
type GithubRepoMetadata = {
  readonly fullName: string;
  readonly description: string;
  readonly homepage: string;
  readonly private: boolean;
  readonly defaultBranch: string;
  readonly createdAt: string;
  readonly pushedAt: string;
  readonly language: string;
  readonly topics: ReadonlyArray<string>;
};

/** One sampled commit subject and authorship summary (never raw diffs or secrets). */
export type GithubCommitSample = {
  readonly date: string;
  readonly subject: string;
  readonly authorName: string;
  readonly authorLogin: string;
  readonly authorEmail: string;
};

/** Bounded, secret-free evidence collected from GitHub REST APIs for one repository. */
export type GithubEvidence = {
  readonly repo: GithubRepoRef;
  readonly metadata: GithubRepoMetadata;
  readonly totalFiles: number;
  readonly topDirectories: ReadonlyArray<{ readonly dir: string; readonly count: number }>;
  readonly languages: ReadonlyArray<{ readonly language: string; readonly count: number }>;
  readonly commits: ReadonlyArray<GithubCommitSample>;
  readonly authorCommits: number;
  readonly distinctAuthors: number;
  readonly authorFilter: string;
  readonly detectedTechnologies: ReadonlyArray<string>;
  readonly files: ReadonlyArray<GithubFileExcerpt>;
};

export class GithubSource extends Context.Service<
  GithubSource,
  {
    readonly configured: boolean;
    readonly collect: (
      repo: GithubRepoRef,
      author?: string,
    ) => Effect.Effect<GithubEvidence, GithubUnread>;
  }
>()('bank/GithubSource') {}

const userAgent = 'eggers-dev-bank-miner/1.0';
const requestTimeout = '10 seconds';
const maxJsonBytes = 5_000_000;
const maxFileExcerptChars = 2400;

const repoSchema = Schema.Struct({
  full_name: Schema.String,
  description: Schema.NullOr(Schema.String),
  homepage: Schema.optionalKey(Schema.NullOr(Schema.String)),
  private: Schema.Boolean,
  default_branch: Schema.String,
  created_at: Schema.String,
  pushed_at: Schema.optionalKey(Schema.NullOr(Schema.String)),
  language: Schema.optionalKey(Schema.NullOr(Schema.String)),
  topics: Schema.optionalKey(Schema.Array(Schema.String)),
});

const treeSchema = Schema.Struct({
  tree: Schema.Array(
    Schema.Struct({
      path: Schema.String,
      type: Schema.String,
      size: Schema.optionalKey(Schema.Number),
    }),
  ),
});

const commitSchema = Schema.Array(
  Schema.Struct({
    commit: Schema.Struct({
      message: Schema.String,
      author: Schema.optionalKey(
        Schema.NullOr(
          Schema.Struct({
            name: Schema.optionalKey(Schema.String),
            email: Schema.optionalKey(Schema.String),
            date: Schema.optionalKey(Schema.String),
          }),
        ),
      ),
    }),
    author: Schema.optionalKey(Schema.NullOr(Schema.Struct({ login: Schema.String }))),
  }),
);

const contentSchema = Schema.Struct({
  content: Schema.optionalKey(Schema.String),
  encoding: Schema.optionalKey(Schema.String),
});

const unread = (problem: GithubUnread['problem'], detail: string) =>
  new GithubUnread({ problem, detail });

/** Decodes GitHub's base64 file content (with embedded newlines) into UTF-8 text. */
function decodeBase64Utf8(encoded: string): string {
  const clean = encoded.replaceAll(/\s+/gu, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.codePointAt(index) ?? 0;
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
}

function toCommitSamples(json: unknown): ReadonlyArray<GithubCommitSample> {
  const decoded = Schema.decodeUnknownOption(commitSchema)(json);
  if (Option.isNone(decoded)) {
    return [];
  }
  return decoded.value.map((item) => ({
    date: (item.commit.author?.date ?? '').slice(0, 10),
    subject: (item.commit.message.split('\n')[0] ?? '').trim(),
    authorName: (item.commit.author?.name ?? '').trim(),
    authorLogin: (item.author?.login ?? '').trim(),
    authorEmail: (item.commit.author?.email ?? '').trim(),
  }));
}

function readGithubJson(url: string, token: string) {
  return Effect.gen(function* () {
    const headers: Record<string, string> = {
      accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28',
      'user-agent': userAgent,
    };
    if (token !== '') {
      headers['authorization'] = `Bearer ${token}`;
    }
    const response = yield* Effect.tryPromise({
      try: (signal) => fetch(url, { signal, redirect: 'manual', headers }),
      catch: (cause) => unread('no-answer', `GitHub request failed: ${String(cause)}`),
    });
    if (response.status >= 300 && response.status < 400) {
      return yield* unread('unreadable', `GitHub redirected (${response.status}).`);
    }
    if (response.status === 404) {
      return yield* unread('not-found', 'Repository or resource not found.');
    }
    if (
      response.status === 429 ||
      (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0')
    ) {
      return yield* unread('rate-limited', `GitHub rate limit hit (${response.status}).`);
    }
    if (response.status === 401 || response.status === 403) {
      return yield* unread('forbidden', `GitHub refused access (${response.status}).`);
    }
    if (!response.ok) {
      return yield* unread(
        response.status >= 500 ? 'no-answer' : 'unreadable',
        `GitHub answered ${response.status}.`,
      );
    }
    const length = Number(response.headers.get('content-length') ?? '0');
    if (length > maxJsonBytes) {
      return yield* unread('unreadable', `GitHub sent ${length} bytes.`);
    }
    const text = yield* Effect.tryPromise({
      try: () => response.text(),
      catch: (cause) => unread('no-answer', `GitHub response broke off: ${String(cause)}`),
    });
    if (text.length > maxJsonBytes) {
      return yield* unread('unreadable', `GitHub sent ${text.length} characters.`);
    }
    return yield* Effect.try({
      try: (): unknown => JSON.parse(text),
      catch: () => unread('unreadable', 'GitHub returned non-JSON data.'),
    });
  }).pipe(
    Effect.timeoutOrElse({
      duration: requestTimeout,
      orElse: () => Effect.fail(unread('no-answer', 'GitHub did not answer in time.')),
    }),
  );
}

/** Encodes each path segment separately so `/` stays intact for GitHub's `/contents/` endpoint. */
function encodeRepoPath(relPath: string): string {
  return relPath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

/** GitHub REST API reader using optional `GITHUB_TOKEN`. Never reads secret paths. */
export const GithubSourceLive = Layer.unwrap(
  githubSettings.pipe(
    Effect.map(({ token: configuredToken }) => {
      const token = Option.isSome(configuredToken)
        ? Redacted.value(configuredToken.value).trim()
        : '';
      return Layer.succeed(GithubSource)({
        configured: token !== '',
        collect: (repo, rawAuthor) =>
          Effect.gen(function* () {
            const base = `https://api.github.com/repos/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}`;
            const repoJson = yield* readGithubJson(base, token);
            const parsedRepo = Schema.decodeUnknownOption(repoSchema)(repoJson);
            if (Option.isNone(parsedRepo)) {
              return yield* unread('unreadable', 'GitHub returned an unexpected repository shape.');
            }
            const meta = parsedRepo.value;
            const branch = meta.default_branch;
            const authorFilter = (rawAuthor ?? '').trim().slice(0, 120);
            const [treeResult, allCommitsResult, filteredCommitsResult] = yield* Effect.all(
              [
                readGithubJson(
                  `${base}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
                  token,
                ).pipe(Effect.result),
                readGithubJson(
                  `${base}/commits?sha=${encodeURIComponent(branch)}&per_page=100`,
                  token,
                ).pipe(Effect.result),
                authorFilter === ''
                  ? Effect.succeed({ _tag: 'Success' as const, success: null })
                  : readGithubJson(
                      `${base}/commits?sha=${encodeURIComponent(branch)}&author=${encodeURIComponent(authorFilter)}&per_page=100`,
                      token,
                    ).pipe(Effect.result),
              ],
              { concurrency: 3 },
            );
            const treePaths =
              treeResult._tag === 'Success'
                ? Option.match(Schema.decodeUnknownOption(treeSchema)(treeResult.success), {
                    onNone: () => [],
                    onSome: (decoded) =>
                      decoded.tree
                        .filter((entry) => entry.type === 'blob' && !isSkippedTreePath(entry.path))
                        .map((entry) => entry.path),
                  })
                : [];
            if (treePaths.length === 0) {
              return yield* unread('empty-repo', 'No readable non-secret files found in tree.');
            }
            const allCommits =
              allCommitsResult._tag === 'Success' ? toCommitSamples(allCommitsResult.success) : [];
            const filteredCommits =
              authorFilter !== '' &&
              filteredCommitsResult._tag === 'Success' &&
              filteredCommitsResult.success !== null
                ? toCommitSamples(filteredCommitsResult.success)
                : [];
            const activeCommits = authorFilter === '' ? allCommits : filteredCommits;
            const authorIds = new Set(
              allCommits
                .map((commit) =>
                  (commit.authorLogin || commit.authorEmail || commit.authorName).toLowerCase(),
                )
                .filter((id) => id !== ''),
            );
            const picked = selectImportantPaths(treePaths);
            const fetched = yield* Effect.forEach(
              picked,
              (relPath) =>
                isGithubSecretPath(relPath)
                  ? Effect.succeed(null)
                  : readGithubJson(
                      `${base}/contents/${encodeRepoPath(relPath)}?ref=${encodeURIComponent(branch)}`,
                      token,
                    ).pipe(
                      Effect.map((json): GithubFileExcerpt | null => {
                        const decoded = Schema.decodeUnknownOption(contentSchema)(json);
                        if (
                          Option.isNone(decoded) ||
                          decoded.value.encoding !== 'base64' ||
                          !decoded.value.content
                        ) {
                          return null;
                        }
                        const text = decodeBase64Utf8(decoded.value.content);
                        return { path: relPath, content: text.slice(0, maxFileExcerptChars) };
                      }),
                      Effect.catch(() => Effect.succeed(null)),
                    ),
              { concurrency: 4 },
            );
            const files = fetched.filter((item): item is GithubFileExcerpt => item !== null);
            const { topDirectories, languages } = summarizeTree(treePaths);
            const topics = meta.topics ?? [];
            return {
              repo,
              metadata: {
                fullName: meta.full_name,
                description: meta.description ?? '',
                homepage: meta.homepage ?? '',
                private: meta.private,
                defaultBranch: branch,
                createdAt: meta.created_at,
                pushedAt: meta.pushed_at ?? meta.created_at,
                language: meta.language ?? '',
                topics,
              },
              totalFiles: treePaths.length,
              topDirectories,
              languages,
              commits: activeCommits.slice(0, 60),
              authorCommits: authorFilter === '' ? allCommits.length : filteredCommits.length,
              distinctAuthors: authorIds.size,
              authorFilter,
              detectedTechnologies: detectManifestTechnologies(files, languages, topics),
              files,
            };
          }),
      });
    }),
  ),
);
