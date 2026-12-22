import { githubSettings } from '@repo/bank/config/github';
import type { GithubRepoRef } from '@repo/bank/contract/import-route';
import * as GithubManifest from '@repo/bank/service/github-manifest';
import type { GithubFileExcerpt, GithubTreeBlob } from '@repo/bank/service/github-manifest';
import * as GithubSecretPath from '@repo/bank/service/github-secret-path';
import * as GithubProblems from '@repo/bank/types/github-unread';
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
  readonly treeTruncated: boolean;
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
    ) => Effect.Effect<GithubEvidence, GithubProblems.GithubUnread>;
  }
>()('bank/GithubSource') {}

const userAgent = 'eggers-dev-bank-miner/1.0';
const requestTimeout = '10 seconds';
const maxJsonBytes = 5_000_000;
const maxFileExcerptChars = 2400;
const regularFileModes = new Set(['100644', '100755']);
const shaPattern = /^[0-9a-f]{40}$/iu;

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
  truncated: Schema.optionalKey(Schema.Boolean),
  tree: Schema.Array(
    Schema.Struct({
      path: Schema.String,
      type: Schema.String,
      mode: Schema.String,
      sha: Schema.String,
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

const blobSchema = Schema.Struct({
  content: Schema.optionalKey(Schema.String),
  encoding: Schema.optionalKey(Schema.String),
});

const unread = (problem: GithubProblems.GithubUnread['problem'], detail: string) =>
  new GithubProblems.GithubUnread({ problem, detail });

/** Decodes base64 UTF-8 strictly inside Effect, skipping corrupt or binary (NUL) blobs. */
export function decodeBase64Text(encoded: string): Effect.Effect<string | null> {
  return Effect.try(() => {
    const clean = encoded.replaceAll(/\s+/gu, '');
    const binary = atob(clean);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      const code = binary.codePointAt(index) ?? 0;
      if (code === 0) {
        return null;
      }
      bytes[index] = code;
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  }).pipe(Effect.match({ onFailure: () => null, onSuccess: (text) => text }));
}

function toCommitSamples(json: unknown): ReadonlyArray<GithubCommitSample> | undefined {
  const decoded = Schema.decodeUnknownOption(commitSchema)(json);
  if (Option.isNone(decoded)) {
    return undefined;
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
    const headers: globalThis.Record<string, string> = {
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
    if (response.status === 409) {
      return yield* unread('empty-repo', 'GitHub reported an empty repository (409).');
    }
    if (
      response.status === 429 ||
      (response.status === 403 &&
        (response.headers.get('x-ratelimit-remaining') === '0' ||
          response.headers.get('retry-after') !== null))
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

/** GitHub REST API reader using optional `GITHUB_TOKEN`. Never reads secret paths or symlinks. */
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
            const [treeJson, allCommitsJson, filteredCommitsJson] = yield* Effect.all(
              [
                readGithubJson(
                  `${base}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
                  token,
                ),
                readGithubJson(
                  `${base}/commits?sha=${encodeURIComponent(branch)}&per_page=100`,
                  token,
                ),
                authorFilter === ''
                  ? Effect.succeed(null)
                  : readGithubJson(
                      `${base}/commits?sha=${encodeURIComponent(branch)}&author=${encodeURIComponent(authorFilter)}&per_page=100`,
                      token,
                    ),
              ],
              { concurrency: 3 },
            );
            const decodedTree = Schema.decodeUnknownOption(treeSchema)(treeJson);
            if (Option.isNone(decodedTree)) {
              return yield* unread('unreadable', 'GitHub returned an unexpected tree shape.');
            }
            const regularBlobs: ReadonlyArray<GithubTreeBlob> = decodedTree.value.tree
              .filter(
                (entry) =>
                  entry.type === 'blob' &&
                  regularFileModes.has(entry.mode) &&
                  shaPattern.test(entry.sha) &&
                  !GithubSecretPath.isSkippedTreePath(entry.path),
              )
              .map((entry) => ({ path: entry.path, sha: entry.sha }));
            if (regularBlobs.length === 0) {
              return yield* unread('empty-repo', 'No readable non-secret files found in tree.');
            }
            const allCommits = toCommitSamples(allCommitsJson);
            if (!allCommits) {
              return yield* unread('unreadable', 'GitHub returned an unexpected commit list.');
            }
            let filteredCommits: ReadonlyArray<GithubCommitSample> = [];
            if (authorFilter !== '') {
              const decodedFiltered = toCommitSamples(filteredCommitsJson);
              if (!decodedFiltered) {
                return yield* unread(
                  'unreadable',
                  'GitHub returned an unexpected author commit list.',
                );
              }
              if (decodedFiltered.length === 0) {
                return yield* unread(
                  'no-author-commits',
                  `No sampled commits matched author "${authorFilter}".`,
                );
              }
              filteredCommits = decodedFiltered;
            }
            const activeCommits = authorFilter === '' ? allCommits : filteredCommits;
            const authorIds = new Set(
              allCommits
                .map((commit) =>
                  (commit.authorLogin || commit.authorEmail || commit.authorName).toLowerCase(),
                )
                .filter((id) => id !== ''),
            );
            const picked = GithubManifest.selectImportantBlobs(regularBlobs);
            const fetched = yield* Effect.forEach(
              picked,
              (blob) =>
                GithubSecretPath.isGithubSecretPath(blob.path)
                  ? Effect.succeed(null)
                  : readGithubJson(`${base}/git/blobs/${encodeURIComponent(blob.sha)}`, token).pipe(
                      Effect.flatMap((json): Effect.Effect<GithubFileExcerpt | null> => {
                        const decoded = Schema.decodeUnknownOption(blobSchema)(json);
                        if (
                          Option.isNone(decoded) ||
                          decoded.value.encoding !== 'base64' ||
                          !decoded.value.content
                        ) {
                          return Effect.succeed(null);
                        }
                        return decodeBase64Text(decoded.value.content).pipe(
                          Effect.map((text) =>
                            text === null
                              ? null
                              : { path: blob.path, content: text.slice(0, maxFileExcerptChars) },
                          ),
                        );
                      }),
                      Effect.match({ onFailure: () => null, onSuccess: (file) => file }),
                    ),
              { concurrency: 4 },
            );
            const files = fetched.filter((item): item is GithubFileExcerpt => item !== null);
            const { topDirectories, languages } = GithubManifest.summarizeTree(
              regularBlobs.map((blob) => blob.path),
            );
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
              totalFiles: regularBlobs.length,
              treeTruncated: decodedTree.value.truncated === true,
              topDirectories,
              languages,
              commits: activeCommits.slice(0, 60),
              authorCommits: authorFilter === '' ? allCommits.length : filteredCommits.length,
              distinctAuthors: authorIds.size,
              authorFilter,
              detectedTechnologies: GithubManifest.detectManifestTechnologies(
                files,
                languages,
                topics,
              ),
              files,
            };
          }),
      });
    }),
  ),
);
