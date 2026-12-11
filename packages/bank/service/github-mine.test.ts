import { expect, test } from 'bun:test';

import { readImport } from '@repo/bank/contract/import';
import {
  cleanMinedText,
  filterVerifiedTechnologies,
  hasDisallowedNoise,
} from '@repo/bank/service/github-hygiene';
import {
  detectManifestTechnologies,
  selectImportantPaths,
} from '@repo/bank/service/github-manifest';
import { mineGithubRepository } from '@repo/bank/service/github-mine';
import { isGithubSecretPath } from '@repo/bank/service/github-secret-path';
import type { GithubEvidence } from '@repo/bank/service/github-source';
import { fakeGithubSource } from '@repo/bank/testing/github';
import { GithubUnread } from '@repo/bank/types/github-unread';
import { ModelNotConnected, fakeModel } from '@repo/model/testing/model';
import { Effect, Layer } from 'effect';

function sampleEvidence(overrides: Partial<GithubEvidence> = {}): GithubEvidence {
  return {
    repo: { owner: 'acme-labs', repo: 'billing-core' },
    metadata: {
      fullName: 'acme-labs/billing-core',
      description: 'Stripe billing coordination and webhook pipeline',
      homepage: 'https://billing.acme.example/docs',
      private: false,
      defaultBranch: 'main',
      createdAt: '2024-02-10T00:00:00Z',
      pushedAt: '2026-12-01T00:00:00Z',
      language: 'TypeScript',
      topics: ['stripe', 'postgresql'],
    },
    totalFiles: 142,
    topDirectories: [
      { dir: 'packages', count: 90 },
      { dir: 'apps', count: 40 },
      { dir: '.github', count: 4 },
    ],
    languages: [
      { language: 'TypeScript', count: 118 },
      { language: 'SQL', count: 14 },
    ],
    commits: [
      {
        date: '2026-11-28',
        subject: 'Add Redis Lua checkout leases and idempotency keys (#412)',
        authorName: 'Owner',
        authorLogin: 'eggdev',
        authorEmail: 'owner@acme.example',
      },
      {
        date: '2026-10-15',
        subject: '[BILL-89] Add daily Stripe entitlement reconciliation',
        authorName: 'Teammate',
        authorLogin: 'teammate',
        authorEmail: 'teammate@acme.example',
      },
    ],
    authorCommits: 42,
    distinctAuthors: 2,
    authorFilter: 'eggdev',
    detectedTechnologies: ['PostgreSQL', 'Redis', 'Stripe', 'TypeScript'],
    files: [
      {
        path: 'README.md',
        content: '# Billing Core\nFail-closed Stripe checkout with Redis leases and PostgreSQL.',
      },
      {
        path: 'package.json',
        content: JSON.stringify({
          dependencies: { stripe: '^17.0.0', ioredis: '^5.0.0', pg: '^8.0.0' },
          devDependencies: { typescript: '^5.7.0', vitest: '^3.0.0' },
        }),
      },
    ],
    ...overrides,
  };
}

test('secret path filter blocks env, key, secret json and newline filenames while allowing safe files', () => {
  for (const secret of [
    '.env',
    '.env.production',
    'apps/api/.env.local',
    'config/app-secret.json',
    'config/service-account-prod.json',
    'secrets/keys.txt',
    '.ssh/id_ed25519',
    'tls/server.pem',
    'config/app-secret.\njson.json',
    'config/service-account\nprod.json',
  ]) {
    expect(isGithubSecretPath(secret)).toBe(true);
  }
  for (const safe of [
    '.env.example',
    '.env.sample',
    'src/secretariat.json',
    'README.md',
    'packages/bank/package.json',
  ]) {
    expect(isGithubSecretPath(safe)).toBe(false);
  }
});

test('selectImportantPaths skips secret files and picks README, manifests and CI', () => {
  const picked = selectImportantPaths([
    '.env',
    'secrets/credentials.json',
    'node_modules/foo/package.json',
    'README.md',
    'package.json',
    'apps/api/package.json',
    'packages/billing/package.json',
    '.github/workflows/ci.yml',
    'apps/api/wrangler.jsonc',
  ]);
  expect(picked).toEqual([
    'README.md',
    'package.json',
    'apps/api/package.json',
    'packages/billing/package.json',
    '.github/workflows/ci.yml',
    'apps/api/wrangler.jsonc',
  ]);
});

test('detectManifestTechnologies finds canonical names from package.json and languages', () => {
  const detected = detectManifestTechnologies(
    [
      {
        path: 'package.json',
        content: JSON.stringify({
          dependencies: { stripe: '^17.0.0', ioredis: '^5.0.0', 'drizzle-orm': '^1.0.0' },
          devDependencies: { vitest: '^3.0.0' },
        }),
      },
    ],
    [{ language: 'TypeScript', count: 20 }],
    ['postgresql'],
  );
  expect(detected).toContain('Stripe');
  expect(detected).toContain('Redis');
  expect(detected).toContain('TypeScript');
  expect(detected).toContain('PostgreSQL');
});

test('hygiene helpers strip PR/ticket refs, drop commit-count noise and filter unverified tech', () => {
  expect(cleanMinedText('Built checkout leases [BILL-89] (#412) for Stripe.', 200)).toBe(
    'Built checkout leases for Stripe.',
  );
  expect(hasDisallowedNoise('Authored 42 commits across the billing service.')).toBe(true);
  expect(hasDisallowedNoise('Loaded secrets from config/app-secret.json on boot.')).toBe(true);
  expect(hasDisallowedNoise('Built fail-closed Stripe checkout leases with Redis Lua.')).toBe(
    false,
  );
  expect(
    filterVerifiedTechnologies(
      ['Stripe', 'FastAPI', 'redis', 'Redis', 'Kubernetes'],
      ['Stripe', 'Redis', 'PostgreSQL'],
      'stripe checkout with redis and postgresql',
    ),
  ).toEqual(['Stripe', 'Redis']);
});

test('mineGithubRepository runs two-pass extraction with Claude-safe schemas and emits valid bank-import JSON', async () => {
  const github = fakeGithubSource({ 'acme-labs/billing-core': sampleEvidence() });
  const model = fakeModel();
  model.answer(
    {
      json: {
        roleKind: 'job',
        roleTitle: 'Staff Engineer',
        projects: [
          {
            name: 'Fail-Closed Stripe Billing Core',
            focus: 'Checkout coordination, leases and reconciliation',
            paths: ['packages/billing'],
          },
        ],
      },
    },
    {
      json: {
        context: 'Billing service needed idempotent checkout under concurrent requests.',
        action: 'Implemented Redis Lua checkout leases and clock-ordered PostgreSQL sync (#412).',
        result: 'Eliminated duplicate checkout charges across retries.',
        learning: 'Fail-closed leases keep Stripe state aligned with database rows.',
        teamSize: '',
        partners: '',
        reach: '',
        technologies: ['Stripe', 'Redis', 'PostgreSQL', 'Kubernetes'],
        facts: [
          {
            text: 'Built fail-closed Stripe checkout coordination using Redis Lua leases and PostgreSQL sync [BILL-89].',
            tier: 'bank',
            question: '',
          },
          {
            text: 'Authored 42 commits across the billing repository.',
            tier: 'bank',
            question: '',
          },
          {
            text: 'Cut failed checkout retries in production.',
            tier: 'bank+question',
            question: 'What measured drop in failed checkouts did you observe in production?',
          },
        ],
      },
    },
  );

  const result = await Effect.runPromise(
    mineGithubRepository('https://github.com/acme-labs/billing-core', 'eggdev').pipe(
      Effect.provide(Layer.mergeAll(github.layer, model.layer)),
    ),
  );

  // Shared cached prompt prefix across Pass 1 and Pass 2, and zero maxItems in schemas.
  expect(model.requests.length).toBe(2);
  expect(model.requests[0]?.context).toBe(model.requests[1]?.context);
  expect(model.requests[0]?.context).toContain('Multiple authors appear in the commit sample');
  for (const request of model.requests) {
    expect(JSON.stringify(request.schema)).not.toContain('"maxItems"');
  }

  // Output parses cleanly through the real bank-import contract.
  const parsed = readImport(result.text);
  expect(parsed.ok).toBe(true);
  if (!parsed.ok) {
    return;
  }
  expect(parsed.block.source).toBe('github:acme-labs/billing-core');
  expect(parsed.block.role?.value.kind).toBe('job');
  expect(parsed.block.role?.value.website).toBe('https://billing.acme.example');
  expect(parsed.block.projects.length).toBe(1);
  const project = parsed.block.projects[0];
  expect(project?.technologies.map((tech) => tech.value.name)).toEqual([
    'Stripe',
    'Redis',
    'PostgreSQL',
  ]);
  expect(project?.facts.map((fact) => fact.value.text)).toEqual([
    'Built fail-closed Stripe checkout coordination using Redis Lua leases and PostgreSQL sync.',
    'Cut failed checkout retries in production.',
  ]);
  expect(project?.facts[1]?.value.tier).toBe('bank+question');
  expect(result.summary.projectsFound).toBe(1);
  expect(result.summary.factsFound).toBe(2);
});

test('mineGithubRepository fails fast on invalid repo, disconnected model and GitHub errors', async () => {
  const github = fakeGithubSource({
    'acme/private-repo': new GithubUnread({ problem: 'forbidden', detail: '403' }),
  });
  const bad = await Effect.runPromise(
    mineGithubRepository('not a repo').pipe(
      Effect.provide(Layer.mergeAll(github.layer, fakeModel().layer)),
      Effect.result,
    ),
  );
  expect(bad._tag).toBe('Failure');
  if (bad._tag === 'Failure') {
    expect(bad.failure).toBeInstanceOf(GithubUnread);
    expect(bad.failure.problem).toBe('invalid-repo');
  }

  const disconnected = await Effect.runPromise(
    mineGithubRepository('acme/private-repo').pipe(
      Effect.provide(Layer.mergeAll(github.layer, ModelNotConnected)),
      Effect.result,
    ),
  );
  expect(disconnected._tag).toBe('Failure');
  if (disconnected._tag === 'Failure') {
    expect(disconnected.failure.problem).toBe('not-connected');
  }
  expect(github.seen.length).toBe(0);

  const forbidden = await Effect.runPromise(
    mineGithubRepository('acme/private-repo').pipe(
      Effect.provide(Layer.mergeAll(github.layer, fakeModel().layer)),
      Effect.result,
    ),
  );
  expect(forbidden._tag).toBe('Failure');
  if (forbidden._tag === 'Failure') {
    expect(forbidden.failure.problem).toBe('forbidden');
  }
});
