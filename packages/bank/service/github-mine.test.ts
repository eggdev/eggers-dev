import { expect, test } from 'bun:test';

import * as BankImport from '@repo/bank/contract/import';
import * as ImportPlan from '@repo/bank/contract/import-plan';
import * as GithubHygiene from '@repo/bank/service/github-hygiene';
import * as GithubManifest from '@repo/bank/service/github-manifest';
import { mineGithubRepository } from '@repo/bank/service/github-mine';
import type { GithubEvidence } from '@repo/bank/service/github-source';
import * as GithubTesting from '@repo/bank/testing/github';
import * as GithubProblems from '@repo/bank/types/github-unread';
import * as ModelTesting from '@repo/model/testing/model';
import { Effect, Layer, Result } from 'effect';

const emptyTree = { roles: [], outside: [] };
const emptyCredentials = { education: [], certifications: [] };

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
    treeTruncated: false,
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

test('detectManifestTechnologies and word-boundary filter prevent Java/SQL/Readme false positives', () => {
  const detected = GithubManifest.detectManifestTechnologies(
    [
      {
        path: 'package.json',
        content: JSON.stringify({
          dependencies: { stripe: '^17.0.0', ioredis: '^5.0.0' },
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

  expect(
    GithubHygiene.filterVerifiedTechnologies(
      ['Java', 'SQL', 'Readme', 'JavaScript', 'PostgreSQL'],
      [],
      ['README documents JavaScript and PostgreSQL.'],
    ),
  ).toEqual(['JavaScript', 'PostgreSQL']);
});

test('hygiene helpers strip bare PR/issue refs and SHAs, drop noisy STAR fields and never promote bank+question', () => {
  expect(
    GithubHygiene.cleanMinedText(
      'Built leases [BILL-89] (#412) Fixed #123 Merged PR 42 Shipped abc1234.',
      200,
    ),
  ).toBe('Built leases Fixed Merged Shipped.');
  expect(GithubHygiene.cleanMinedText('#123', 200)).toBe('');
  expect(GithubHygiene.cleanMinedText('#123.', 200)).toBe('');
  expect(GithubHygiene.cleanMinedText('Built fail-closed Stripe checkout leases(#412).', 200)).toBe(
    'Built fail-closed Stripe checkout leases.',
  );
  expect(GithubHygiene.hasDisallowedNoise('Authored 42 commits across the billing service.')).toBe(
    true,
  );
  expect(GithubHygiene.hasDisallowedNoise('Shipped abc1234 to production.')).toBe(true);
  expect(GithubHygiene.hasDisallowedNoise('Loaded config/app-secret.json on boot.')).toBe(true);

  const assembled = GithubHygiene.assembleBankImportBlock({
    evidence: sampleEvidence({
      repo: { owner: 'eggdev', repo: 'ENG-42' },
      metadata: {
        ...sampleEvidence().metadata,
        fullName: 'eggdev/ENG-42',
        homepage: `https://example.org/${'a'.repeat(530)}`,
      },
    }),
    roleKind: 'side',
    roleTitle: 'Creator',
    projects: [
      {
        name: 'Billing API',
        context: '#123',
        action: 'Authored 42 commits for Stripe.',
        result: 'Zero duplicate charges.',
        learning: '',
        teamSize: '#123',
        partners: '',
        reach: '',
        technologies: ['Stripe'],
        facts: [
          { text: '#123', tier: 'bank', question: '' },
          { text: 'Fixed #123', tier: 'bank', question: '' },
          { text: 'Merged PR 42', tier: 'bank', question: '' },
          { text: 'Worked on #123', tier: 'bank', question: '' },
          { text: 'See also PR 42', tier: 'bank', question: '' },
          { text: 'Automated reconciliation (#412).', tier: 'bank', question: '' },
          {
            text: 'Cut checkout failures in production.',
            tier: 'bank+question',
            question: 'Worked on #123',
          },
          {
            text: 'Reduced webhook latency across tenants.',
            tier: 'bank+question',
            question: 'Which percentile?',
          },
        ],
      },
      {
        name: 'Billing-API',
        context: 'Duplicate name with hyphen.',
        action: '',
        result: '',
        learning: '',
        teamSize: '',
        partners: '',
        reach: '',
        technologies: ['Stripe'],
        facts: [{ text: 'Duplicate project fact.', tier: 'bank', question: '' }],
      },
    ],
    nowMs: Date.parse('2026-12-11T00:00:00Z'),
  });

  expect(assembled.ok).toBe(true);
  if (!assembled.ok) {
    return;
  }
  const parsed = BankImport.readImport(assembled.text);
  expect(parsed.ok).toBe(true);
  if (!parsed.ok) {
    return;
  }
  const { role, projects } = parsed.block;
  expect(role?.value.employer).toBe('ENG-42');
  expect(role?.value.website).toBe('');
  expect(role?.problems).toEqual([]);
  expect(projects.length).toBe(1);
  const project = projects[0];
  if (!project) {
    return;
  }
  expect(project.value.context).toBe('');
  expect(project.value.action).toBe('');
  expect(project.value.teamSize).toBe('');
  expect(project.facts.map((fact) => fact.value.text)).toEqual([
    'Automated reconciliation.',
    'Cut checkout failures in production.',
    'Reduced webhook latency across tenants.',
  ]);
  expect(project.facts.map((fact) => fact.value.tier)).toEqual([
    'bank',
    'bank+question',
    'bank+question',
  ]);
  expect(project.facts[1]?.value.question).toContain('Confirm this detail');
  expect(project.facts[2]?.value.question).toBe('Which percentile?');

  const preview = ImportPlan.previewImport(
    parsed.block,
    emptyTree,
    { kind: 'bank' },
    emptyCredentials,
  );
  const ticks = ImportPlan.defaultTicks(preview);
  const previewFacts = preview.projects[0]?.facts ?? [];
  expect(previewFacts.map((fact) => ticks.has(fact.key))).toEqual([true, false, false]);
});

test('mineGithubRepository runs two-pass extraction with Claude-safe schemas and fails fast on errors', async () => {
  const github = GithubTesting.fakeGithubSource({
    'acme-labs/billing-core': sampleEvidence(),
    'acme/private-repo': new GithubProblems.GithubUnread({ problem: 'forbidden', detail: '403' }),
  });
  const model = ModelTesting.fakeModel();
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
        ],
      },
    },
  );

  const result = await Effect.runPromise(
    mineGithubRepository('https://github.com/acme-labs/billing-core', 'eggdev').pipe(
      Effect.provide(Layer.mergeAll(github.layer, model.layer)),
    ),
  );
  expect(model.requests.length).toBe(2);
  expect(model.requests[0]?.context).toBe(model.requests[1]?.context);
  for (const request of model.requests) {
    expect(JSON.stringify(request.schema)).not.toContain('"maxItems"');
  }
  const parsed = BankImport.readImport(result.text);
  expect(parsed.ok).toBe(true);
  expect(result.summary.projectsFound).toBe(1);
  expect(result.summary.factsFound).toBe(1);
  expect(result.summary.treeTruncated).toBe(false);

  const disconnected = await Effect.runPromise(
    mineGithubRepository('acme/private-repo').pipe(
      Effect.provide(Layer.mergeAll(github.layer, ModelTesting.ModelNotConnected)),
      Effect.result,
    ),
  );
  expect(disconnected._tag).toBe('Failure');
  if (Result.isFailure(disconnected)) {
    expect(disconnected.failure.problem).toBe('not-connected');
  }
});

test('detects catalog technologies from Clerk, PostHog, Mastra and SQLAlchemy packages', () => {
  for (const [dependency, technology] of [
    ['@clerk/nextjs', 'Clerk'],
    ['@clerk/backend', 'Clerk'],
    ['posthog-js', 'PostHog'],
    ['posthog-node', 'PostHog'],
    ['@mastra/core', 'Mastra'],
    ['sqlalchemy', 'SQLAlchemy'],
  ] as const) {
    expect(
      GithubManifest.detectManifestTechnologies(
        [
          {
            path: 'package.json',
            content: JSON.stringify({ dependencies: { [dependency]: '1' } }),
          },
        ],
        [],
        [],
      ),
    ).toContain(technology);
  }
});
