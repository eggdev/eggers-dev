import { expect, test } from 'bun:test';

import * as GithubManifest from '@repo/bank/service/github-manifest';
import * as GithubSecretPath from '@repo/bank/service/github-secret-path';
import * as GithubSourceModule from '@repo/bank/service/github-source';
import { ConfigProvider, Effect, Layer, Result } from 'effect';

const makeBlob = (path: string, suffix: string) => ({ path, sha: suffix.repeat(40) });

const jsonResponse = (
  body: unknown,
  status = 200,
  headers: globalThis.Record<string, string> = {},
) => Response.json(body, { status, headers });

function urlOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') {
    return input;
  }
  if (input instanceof URL) {
    return input.href;
  }
  return input.url;
}

test('secret path filter blocks env, secret json, key and newline filenames while allowing safe files', () => {
  for (const secret of [
    '.env',
    '.env.production',
    'prod.env',
    'apps/api/.env.local',
    'config/app-secret.json',
    'config/mysecret.json',
    'config/service-account-prod.json',
    'secrets/keys.txt',
    '.ssh/id_ed25519',
    'tls/server.pem',
    'config/app-secret.\njson.json',
    'config/service-account\nprod.json',
  ]) {
    expect(GithubSecretPath.isGithubSecretPath(secret)).toBe(true);
  }
  for (const safe of [
    '.env.example',
    '.env.sample',
    'src/secretariat.json',
    'README.md',
    'packages/bank/package.json',
  ]) {
    expect(GithubSecretPath.isGithubSecretPath(safe)).toBe(false);
  }
});

test('selectImportantBlobs skips secret files and preserves immutable SHAs', () => {
  const picked = GithubManifest.selectImportantBlobs([
    makeBlob('.env', '0'),
    makeBlob('secrets/credentials.json', '1'),
    makeBlob('node_modules/foo/package.json', '2'),
    makeBlob('README.md', 'a'),
    makeBlob('package.json', 'b'),
    makeBlob('apps/api/package.json', 'c'),
    makeBlob('.github/workflows/ci.yml', 'd'),
    makeBlob('apps/api/wrangler.jsonc', 'e'),
  ]);
  expect(picked.map((item) => item.path)).toEqual([
    'README.md',
    'package.json',
    'apps/api/package.json',
    '.github/workflows/ci.yml',
    'apps/api/wrangler.jsonc',
  ]);
  expect(picked[0]?.sha).toBe('a'.repeat(40));
});

test('decodeBase64Text rejects corrupt base64, invalid UTF-8 and NUL binary data cleanly', async () => {
  expect(await Effect.runPromise(GithubSourceModule.decodeBase64Text('SGVsbG8gd29ybGQ='))).toBe(
    'Hello world',
  );
  expect(
    await Effect.runPromise(GithubSourceModule.decodeBase64Text('%%%not-base64%%%')),
  ).toBeNull();
  expect(await Effect.runPromise(GithubSourceModule.decodeBase64Text('AAECAw=='))).toBeNull();
  expect(await Effect.runPromise(GithubSourceModule.decodeBase64Text('/+8='))).toBeNull();
});

test('GithubSourceLive skips symlinks, fetches immutable blobs, preserves upstream errors and fails on empty author filter', async () => {
  const originalFetch = globalThis.fetch;
  const requestedUrls: string[] = [];
  const readmeSha = '1'.repeat(40);
  const symlinkSha = '2'.repeat(40);

  let mode: 'ok' | 'tree-503' | 'author-503' | 'author-empty' | 'secondary-403' = 'ok';

  globalThis.fetch = ((input: RequestInfo | URL) => {
    const url = urlOf(input);
    requestedUrls.push(url);
    if (url.endsWith('/repos/acme/app')) {
      return Promise.resolve(
        jsonResponse({
          full_name: 'acme/app',
          description: 'Demo',
          homepage: '',
          private: true,
          default_branch: 'main',
          created_at: '2025-01-01T00:00:00Z',
          pushed_at: '2026-12-01T00:00:00Z',
          language: 'TypeScript',
          topics: [],
        }),
      );
    }
    if (url.includes('/git/trees/')) {
      if (mode === 'tree-503') {
        return Promise.resolve(jsonResponse({ message: 'unavailable' }, 503));
      }
      if (mode === 'secondary-403') {
        return Promise.resolve(
          jsonResponse({ message: 'secondary limit' }, 403, { 'retry-after': '60' }),
        );
      }
      return Promise.resolve(
        jsonResponse({
          truncated: true,
          tree: [
            { path: 'README.md', type: 'blob', mode: '120000', sha: symlinkSha },
            { path: 'package.json', type: 'blob', mode: '100644', sha: readmeSha },
          ],
        }),
      );
    }
    if (url.includes('/commits?') && url.includes('author=')) {
      if (mode === 'author-503') {
        return Promise.resolve(jsonResponse({ message: 'down' }, 503));
      }
      const commits =
        mode === 'author-empty'
          ? []
          : [
              {
                commit: {
                  message: 'Init',
                  author: { name: 'Owner', date: '2026-12-01T00:00:00Z' },
                },
                author: { login: 'owner' },
              },
            ];
      return Promise.resolve(jsonResponse(commits));
    }
    if (url.includes('/commits?')) {
      return Promise.resolve(
        jsonResponse([
          {
            commit: { message: 'Init', author: { name: 'Owner', date: '2026-12-01T00:00:00Z' } },
            author: { login: 'owner' },
          },
        ]),
      );
    }
    if (url.endsWith(`/git/blobs/${readmeSha}`)) {
      return Promise.resolve(
        jsonResponse({
          encoding: 'base64',
          content: btoa(JSON.stringify({ dependencies: { stripe: '^17.0.0' } })),
        }),
      );
    }
    return Promise.resolve(jsonResponse({ message: 'not found' }, 404));
  }) as typeof fetch;

  const liveLayer = Layer.orDie(
    GithubSourceModule.GithubSourceLive.pipe(
      Layer.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env: {} }))),
    ),
  );
  const runCollect = (author?: string) =>
    Effect.runPromise(
      Effect.gen(function* () {
        return yield* (yield* GithubSourceModule.GithubSource).collect(
          { owner: 'acme', repo: 'app' },
          author,
        );
      }).pipe(Effect.provide(liveLayer), Effect.result),
    );

  try {
    mode = 'ok';
    const ok = await runCollect('owner');
    expect(ok._tag).toBe('Success');
    if (Result.isSuccess(ok)) {
      expect(ok.success.treeTruncated).toBe(true);
      expect(ok.success.files.map((file) => file.path)).toEqual(['package.json']);
      expect(requestedUrls.some((url) => url.includes('/contents/'))).toBe(false);
      expect(requestedUrls.some((url) => url.includes(symlinkSha))).toBe(false);
      expect(requestedUrls.some((url) => url.endsWith(`/git/blobs/${readmeSha}`))).toBe(true);
    }

    mode = 'tree-503';
    const treeErr = await runCollect();
    expect(treeErr._tag).toBe('Failure');
    if (Result.isFailure(treeErr)) {
      expect(treeErr.failure.problem).toBe('no-answer');
    }

    mode = 'secondary-403';
    const rateErr = await runCollect();
    expect(rateErr._tag).toBe('Failure');
    if (Result.isFailure(rateErr)) {
      expect(rateErr.failure.problem).toBe('rate-limited');
    }

    mode = 'author-503';
    const authorErr = await runCollect('owner');
    expect(authorErr._tag).toBe('Failure');
    if (Result.isFailure(authorErr)) {
      expect(authorErr.failure.problem).toBe('no-answer');
    }

    mode = 'author-empty';
    const noAuthor = await runCollect('ghost');
    expect(noAuthor._tag).toBe('Failure');
    if (Result.isFailure(noAuthor)) {
      expect(noAuthor.failure.problem).toBe('no-author-commits');
    }
  } finally {
    globalThis.fetch = originalFetch;
  }
});
