import { expect, test } from 'bun:test';

import * as Import from '@repo/bank/contract/import';
import * as ImportRoute from '@repo/bank/contract/import-route';
import type { GithubEvidence } from '@repo/bank/service/github-source';
import * as Github from '@repo/bank/testing/github';
import * as GithubUnread2 from '@repo/bank/types/github-unread';
import { Actors } from '@repo/identity/service/actors';
import * as Actor from '@repo/identity/testing/actor';
import * as Model from '@repo/model/testing/model';
import * as Fields from '@repo/sync/contract/fields';
import * as SessionEnded2 from '@repo/sync/types/session-ended';
import { Effect, Layer } from 'effect';

import * as Socket from '@/test/socket';

const repoEvidence: GithubEvidence = {
  repo: { owner: 'eggdev', repo: 'eggers-dev' },
  metadata: {
    fullName: 'eggdev/eggers-dev',
    description: 'Local-first personal career knowledge bank and studio',
    homepage: 'https://eggers.dev',
    private: false,
    defaultBranch: 'main',
    createdAt: '2026-01-10T00:00:00Z',
    pushedAt: '2026-12-10T00:00:00Z',
    language: 'TypeScript',
    topics: ['cloudflare-workers', 'effect'],
  },
  totalFiles: 310,
  treeTruncated: false,
  topDirectories: [
    { dir: 'packages', count: 200 },
    { dir: 'apps', count: 80 },
  ],
  languages: [{ language: 'TypeScript', count: 280 }],
  commits: [
    {
      date: '2026-12-10',
      subject: 'Add offline repo evidence miner',
      authorName: 'Brendan',
      authorLogin: 'eggdev',
      authorEmail: 'owner@eggers.dev',
    },
  ],
  authorCommits: 100,
  distinctAuthors: 1,
  authorFilter: '',
  detectedTechnologies: ['Cloudflare Workers', 'Effect', 'TypeScript'],
  files: [{ path: 'README.md', content: '# Eggers.dev\nLocal-first career studio on Workers.' }],
};

function postMine(base: string, body: unknown) {
  return Effect.promise(async () => {
    const response = await fetch(new URL(ImportRoute.mineGithubRepo.path, base), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    return {
      status: response.status,
      cache: response.headers.get('cache-control'),
      body: (await response.json()) as unknown,
    };
  });
}

test('POST /studio/bank-mine returns a valid bank-import block for the signed-in owner', async () => {
  const github = Github.fakeGithubSource({
    'eggdev/eggers-dev': repoEvidence,
    'eggdev/secret-repo': new GithubUnread2.GithubUnread({ problem: 'forbidden', detail: '403' }),
    'eggdev/throttled': new GithubUnread2.GithubUnread({ problem: 'rate-limited', detail: '429' }),
    'eggdev/other-repo': new GithubUnread2.GithubUnread({
      problem: 'no-author-commits',
      detail: '0 matches',
    }),
  });
  const model = Model.fakeModel();
  model.answer(
    {
      json: {
        roleKind: 'side',
        roleTitle: 'Creator',
        projects: [
          {
            name: 'Eggers.dev Studio',
            focus: 'Sync and AI resume studio',
            paths: ['packages/bank'],
          },
        ],
      },
    },
    {
      json: {
        context: 'Built a single-owner career knowledge bank and tailoring studio.',
        action: 'Implemented a Durable Object SQLite sync engine and Workers AI model pipeline.',
        result: 'Runs on Cloudflare Workers with end-to-end grounded resume checks.',
        learning: 'Strict contracts keep client and server validation aligned.',
        teamSize: '',
        partners: '',
        reach: '',
        technologies: ['Cloudflare Workers', 'Effect', 'TypeScript'],
        facts: [
          {
            text: 'Built a local-first career knowledge bank synced over Durable Object SQLite on Cloudflare Workers.',
            tier: 'bank',
            question: '',
          },
        ],
      },
    },
  );

  const answers = await Effect.runPromise(
    Effect.gen(function* () {
      const base = (yield* Socket.syncUrl).replace('ws', 'http').replace(/\/sync$/u, '');
      return {
        ok: yield* postMine(base, { repo: 'https://github.com/eggdev/eggers-dev' }),
        badRepo: yield* postMine(base, { repo: 'https://evil.example/a/b' }),
        forbidden: yield* postMine(base, { repo: 'eggdev/secret-repo' }),
        missing: yield* postMine(base, { repo: 'eggdev/does-not-exist' }),
        throttled: yield* postMine(base, { repo: 'eggdev/throttled' }),
        noAuthor: yield* postMine(base, { repo: 'eggdev/other-repo', author: 'ghost' }),
      };
    }).pipe(
      Effect.provide(
        Socket.testServerWith(Actor.ActorsTest(), undefined, model.layer, undefined, github.layer),
      ),
    ),
  );

  expect(answers.ok.status).toBe(200);
  expect(answers.ok.cache).toBe('private, no-store');
  expect(Fields.matches(ImportRoute.mineGithubResultFields, answers.ok.body)).toBe(true);
  if (Fields.matches(ImportRoute.mineGithubResultFields, answers.ok.body)) {
    expect(answers.ok.body.repo).toBe('eggdev/eggers-dev');
    expect(Import.readImport(answers.ok.body.text).ok).toBe(true);
  }
  expect(answers.badRepo.status).toBe(400);
  expect(answers.forbidden.status).toBe(403);
  expect(answers.missing.status).toBe(404);
  expect(answers.throttled.status).toBe(429);
  expect(answers.noAuthor.status).toBe(422);
});

test('POST /studio/bank-mine refuses visitors and returns 503 when no model is connected', async () => {
  const noSession = Layer.succeed(Actors)({
    fromHeaders: () => Effect.die(new SessionEnded2.SessionEnded({ code: 4401 })),
  });
  const unauth = await Effect.runPromise(
    Effect.gen(function* () {
      const base = (yield* Socket.syncUrl).replace('ws', 'http').replace(/\/sync$/u, '');
      const response = yield* Effect.promise(() =>
        fetch(new URL(ImportRoute.mineGithubRepo.path, base), {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ repo: 'eggdev/eggers-dev' }),
        }),
      );
      return response.status;
    }).pipe(Effect.provide(Socket.testServerWith(noSession))),
  );
  expect(unauth).toBeGreaterThanOrEqual(400);

  const disconnected = await Effect.runPromise(
    Effect.gen(function* () {
      const base = (yield* Socket.syncUrl).replace('ws', 'http').replace(/\/sync$/u, '');
      return yield* postMine(base, { repo: 'eggdev/eggers-dev' });
    }).pipe(
      Effect.provide(Socket.testServerWith(Actor.ActorsTest(), undefined, Model.ModelNotConnected)),
    ),
  );
  expect(disconnected.status).toBe(503);
});
