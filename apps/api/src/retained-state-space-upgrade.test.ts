import { Database as BunSqlite } from 'bun:sqlite';
import { describe, expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import * as Github from '@repo/bank/testing/github';
import * as Actor from '@repo/identity/testing/actor';
import * as Jobs from '@repo/jobs/testing/jobs';
import * as Spend from '@repo/model/service/spend';
import * as Decision from '@repo/model/testing/decision';
import * as Model2 from '@repo/model/testing/model';
import * as ProfileContract from '@repo/profile/contract/profile';
import { DatabaseSqlite } from '@repo/sync/runtime/database-sqlite.server';
import { WakeLocal } from '@repo/sync/runtime/wake.server';
import * as Migrations from '@repo/sync/service/migrations';
import * as Sessions from '@repo/sync/service/sessions';
import { Effect, Layer } from 'effect';
import { HttpRouter } from 'effect/http';

import * as MigrationTables from '@/migration-compat-tables';
import * as Server from '@/server';

const repoRoot = path.resolve(import.meta.dirname, '../../..');
const ownerActor = { userId: 'owner', organizationId: 'owner' };

const publicFactText = 'Cut queue backlog by 42 percent across 3 clusters.';
const privateFactText = 'PRIVATE_STEALTH_FACT_DO_NOT_LEAK_9481';
const privateRoleEmployer = 'PRIVATE_STEALTH_EMPLOYER_6610';
const privateCertName = 'PRIVATE_CERT_SECRET_8812';
const privateJobNotes = 'PRIVATE_JOB_SALARY_NOTE_7721';
const publishedSlug = 'effect-do-architecture';
const publishedTitle = 'Zero-Server Durable Object Architecture';
const publishedBody = 'How one SQLite Durable Object holds bank, writing, and jobs.';
const draftSlug = 'unpublished-stealth-roadmap';
const draftBody = 'UNPUBLISHED_DRAFT_SECRET_4410';
const postUpgradePublicFact = 'Shipped exact-SHA Cloudflare Worker canaries across Web and API.';
const postUpgradePrivateFact = 'POST_UPGRADE_PRIVATE_FACT_3319';

function toRecord(value: unknown): globalThis.Record<string, unknown> {
  return typeof value === 'object' && value !== null && !globalThis.Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};
}

function stringListOf(items: unknown, field: string): string[] {
  if (!globalThis.Array.isArray(items)) {
    return [];
  }
  return items.flatMap((entry) => {
    const val = toRecord(entry)[field];
    return typeof val === 'string' ? [val] : [];
  });
}

function seedEarlierSpaceDatabase(filename: string) {
  const db = new BunSqlite(filename);
  try {
    const execFile = (relPath: string) => {
      const sql = readFileSync(path.join(repoRoot, relPath), 'utf-8');
      for (const stmt of Migrations.splitSqlStatements(sql)) {
        db.run(stmt);
      }
    };
    const ensureJournal = (pkg: string, names: ReadonlyArray<string>) => {
      db.run(
        `CREATE TABLE IF NOT EXISTS "__migrations_${pkg}" (id INTEGER PRIMARY KEY AUTOINCREMENT, hash TEXT NOT NULL, created_at numeric, name TEXT, applied_at TEXT)`,
      );
      for (const [idx, name] of names.entries()) {
        db.run(
          `INSERT INTO "__migrations_${pkg}" (hash, created_at, name, applied_at) VALUES (?, ?, ?, ?)`,
          [`hash-${pkg}-${idx}`, Date.now(), name, new Date().toISOString()],
        );
      }
    };

    // Earlier schema snapshot: profile at 0001 (before how_i_work in 0002),
    // bank at 0001..0004 (before role_kind, agent_stats, resume_meta),
    // writing at 0001, jobs at legacy 0001..0013 (before 0014+), and no references table yet.
    execFile('packages/sync/repo/migrations/0001_init.sql');
    ensureJournal('sync', ['20261201022428_init']);
    execFile('packages/access/repo/migrations/0001_init.sql');
    ensureJournal('access', ['20261201022857_init']);
    execFile('packages/profile/repo/migrations/0001_init.sql');
    ensureJournal('profile', ['20261201022859_init']);
    execFile('packages/chat/repo/migrations/0001_init.sql');
    ensureJournal('chat', ['20261201022858_init']);
    for (const rel of [
      'packages/bank/repo/migrations/0001_init.sql',
      'packages/bank/repo/migrations/0002_role_website.sql',
      'packages/bank/repo/migrations/0003_technologies.sql',
      'packages/bank/repo/migrations/0004_credentials_and_coach.sql',
    ]) {
      execFile(rel);
    }
    ensureJournal('bank', [
      '20261201022857_init',
      '20261201164927_role_website',
      '20261201182134_technologies',
      '20261202040112_credentials_and_coach',
    ]);
    execFile('packages/writing/repo/migrations/0001_post.sql');
    ensureJournal('writing', ['0001_post']);
    for (const [, rel] of MigrationTables.legacyJobsMigrations) {
      execFile(rel);
    }
    ensureJournal(
      'jobs',
      MigrationTables.legacyJobsMigrations.map(([name]) => name),
    );

    const now = 1_766_000_000_000;
    db.run(
      'INSERT INTO profiles (id, organization_id, name, headline, pitch, voice, email, phone, place, links, search_title, search_description, preview_image, show_in_search, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        ProfileContract.profileId,
        'owner',
        'Brendan Eggers',
        'Principal Systems Engineer',
        'Local-first Effect systems on Cloudflare.',
        'Direct and factual.',
        'brendan@example.test',
        '',
        'New York, NY',
        '[]',
        '',
        '',
        '',
        1,
        now,
      ],
    );

    db.run(
      'INSERT INTO bank_roles (id, organization_id, employer, title, start, "end", is_private, created_at, updated_at, website) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        'role-public',
        'owner',
        'Quillfeather Systems',
        'Staff Platform Engineer',
        '2022-03',
        '',
        0,
        now,
        now,
        'https://quillfeather.example',
      ],
    );
    db.run(
      'INSERT INTO bank_projects (id, organization_id, role_id, name, context, action, result, learning, is_private, created_at, updated_at, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        'proj-public',
        'owner',
        'role-public',
        'Queue Engine',
        'High backlog',
        'Partitioned consumers',
        '42% faster drain',
        'Backpressure early',
        0,
        now,
        now,
        1,
      ],
    );
    db.run(
      'INSERT INTO bank_facts (id, organization_id, project_id, text, is_private, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      ['fact-public', 'owner', 'proj-public', publicFactText, 0, now, now],
    );
    db.run(
      'INSERT INTO bank_education (id, organization_id, school, degree, field, start, "end", honors, is_private, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        'edu-public',
        'owner',
        'Fernwick University',
        'BSc',
        'Computer Science',
        '2014-09',
        '2018-05',
        '',
        0,
        now,
        now,
      ],
    );

    db.run(
      'INSERT INTO bank_roles (id, organization_id, employer, title, start, "end", is_private, created_at, updated_at, website) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        'role-private',
        'owner',
        privateRoleEmployer,
        'Stealth Advisor',
        '2024-01',
        '',
        1,
        now,
        now,
        '',
      ],
    );
    db.run(
      'INSERT INTO bank_projects (id, organization_id, role_id, name, context, action, result, learning, is_private, created_at, updated_at, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ['proj-private', 'owner', 'role-private', 'Stealth Kernel', '', '', '', '', 1, now, now, 0],
    );
    db.run(
      'INSERT INTO bank_facts (id, organization_id, project_id, text, is_private, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      ['fact-private', 'owner', 'proj-public', privateFactText, 1, now, now],
    );
    db.run(
      'INSERT INTO bank_certifications (id, organization_id, name, issuer, year, expires, link, is_private, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ['cert-private', 'owner', privateCertName, 'InternalSec', '2025', '', '', 1, now, now],
    );

    db.run(
      'INSERT INTO writing_posts (organization_id, id, slug, title, summary, body, search_title, search_description, preview_image, show_in_search, created_at, updated_at, published_at, first_published_at, version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        'owner',
        'post-published',
        publishedSlug,
        publishedTitle,
        'SQLite inside Cloudflare Durable Objects.',
        publishedBody,
        '',
        '',
        '',
        1,
        now,
        now,
        now,
        now,
        1,
      ],
    );
    db.run(
      'INSERT INTO writing_posts (organization_id, id, slug, title, summary, body, search_title, search_description, preview_image, show_in_search, created_at, updated_at, published_at, first_published_at, version) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        'owner',
        'post-draft',
        draftSlug,
        'Private Draft Roadmap',
        'Draft summary',
        draftBody,
        '',
        '',
        '',
        0,
        now,
        now,
        null,
        null,
        1,
      ],
    );

    db.run(
      'INSERT INTO jobs_companies (id, organization_id, name, board_url, last_read_at, last_posting_count, last_kept_count, last_problem, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        'comp-retained',
        'owner',
        'Fernwick Maps',
        'https://boards.greenhouse.io/fernwick',
        null,
        0,
        0,
        '',
        now,
        now,
      ],
    );
    db.run(
      'INSERT INTO jobs_jobs (id, organization_id, company, title, place, posting, url, source, posting_key, company_id, stage, listed, read_state, read_problem, found_at, updated_at, posted_at, closes_at, workplace, employment, department, pay, stage_history, applied_at, applied_via, follow_up_at, notes, prompt_alerts, repost_count) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        'job-retained',
        'owner',
        'Fernwick Maps',
        'Principal Queue Engineer',
        'Remote',
        'Distributed queues and TypeScript systems.',
        'https://fernwick.example/jobs/1',
        'typed',
        'fernwick-1',
        'comp-retained',
        'Saved',
        1,
        'done',
        '',
        now,
        now,
        null,
        null,
        'Remote',
        'Full-time',
        'Platform',
        '',
        '[]',
        null,
        '',
        null,
        privateJobNotes,
        '[]',
        0,
      ],
    );
  } finally {
    db.close();
  }
}

const testSpaceLayer = Layer.mergeAll(
  Actor.ActorsTest(ownerActor),
  Actor.OwnerTest(ownerActor),
  Actor.ServiceTokensTest(ownerActor),
  Jobs.JobBoardsTest(),
  Github.GithubSourceTest(),
  Model2.ModelNotConnected,
  Decision.DecisionModelNotConnected,
  Layer.succeed(Spend.ModelSpend)(Spend.memorySpend()),
);

async function callMcpTool(
  handler: (request: Request) => Promise<Response>,
  id: number,
  name: string,
  args: globalThis.Record<string, unknown> = {},
) {
  const response = await handler(
    new Request('http://space/studio/mcp', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-test-service-token': 'mcp',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id,
        method: 'tools/call',
        params: { name, arguments: args },
      }),
    }),
  );
  expect(response.status).toBe(200);
  const result = toRecord(toRecord(await response.json())['result']);
  expect(result['isError'] === true).toBe(false);
  return toRecord(result['structuredContent']);
}

describe('retained-state Space Durable Object additive migration compatibility', () => {
  test('upgrades an earlier Space SQLite state with zero data loss, strict public privacy, and working Studio writes', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'eggers-space-upgrade-'));
    try {
      const sqliteFile = path.join(dir, 'space-owner.sqlite');
      seedEarlierSpaceDatabase(sqliteFile);

      const { handler, dispose } = HttpRouter.toWebHandler(
        Server.spaceApi(DatabaseSqlite(sqliteFile), {
          sessions: Sessions.SessionsLive.pipe(Layer.provide(WakeLocal)),
          committed: Effect.void,
        }).pipe(Layer.provide(testSpaceLayer)),
        { disableLogger: true },
      );

      try {
        const health = await handler(new Request('http://space/health'));
        expect(health.status).toBe(200);

        const studioBank = await callMcpTool(handler, 1, 'get_bank', { includePrivate: true });
        expect(stringListOf(studioBank['roles'], 'id')).toEqual(
          expect.arrayContaining(['role-public', 'role-private']),
        );
        expect(stringListOf(studioBank['facts'], 'text')).toEqual(
          expect.arrayContaining([publicFactText, privateFactText]),
        );
        expect(stringListOf(studioBank['certifications'], 'name')).toContain(privateCertName);

        const studioJobsRes = await handler(new Request('http://space/studio/query/jobs?limit=25'));
        expect(studioJobsRes.status).toBe(200);
        const studioJobs = toRecord(await studioJobsRes.json());
        expect(stringListOf(studioJobs['jobs'], 'id')).toContain('job-retained');

        const retainedJobDetail = await callMcpTool(handler, 2, 'get_job', {
          jobId: 'job-retained',
        });
        expect(toRecord(retainedJobDetail['job'])['notes']).toBe(privateJobNotes);

        const ownerWritingListRes = await handler(new Request('http://space/studio/query/writing'));
        expect(ownerWritingListRes.status).toBe(200);
        const ownerWritingText = await ownerWritingListRes.text();
        expect(ownerWritingText).toContain(publishedSlug);
        expect(ownerWritingText).toContain(draftSlug);

        const [pubProfileRes, pubBankRes, pubWritingListRes, pubArticleRes, pubDraftRes] =
          await Promise.all([
            handler(new Request('http://space/public/profile')),
            handler(new Request('http://space/public/bank')),
            handler(new Request('http://space/public/writing')),
            handler(new Request(`http://space/public/writing/${publishedSlug}`)),
            handler(new Request(`http://space/public/writing/${draftSlug}`)),
          ]);
        expect(pubProfileRes.status).toBe(200);
        expect(pubBankRes.status).toBe(200);
        expect(pubWritingListRes.status).toBe(200);
        expect(pubArticleRes.status).toBe(200);
        expect(pubDraftRes.status).toBe(404);

        const [pubProfileBody, pubBankBody, pubWritingListBody, pubArticleBody] = await Promise.all(
          [pubProfileRes.text(), pubBankRes.text(), pubWritingListRes.text(), pubArticleRes.text()],
        );
        expect(pubProfileBody).toContain('Brendan Eggers');
        expect(pubBankBody).toContain(publicFactText);
        expect(pubBankBody).toContain('Fernwick University');
        expect(pubWritingListBody).toContain(publishedTitle);
        expect(pubArticleBody).toContain(publishedBody);

        const combinedPublicPayload = [
          pubProfileBody,
          pubBankBody,
          pubWritingListBody,
          pubArticleBody,
        ].join('\n');
        for (const secretMarker of [
          privateFactText,
          privateRoleEmployer,
          privateCertName,
          privateJobNotes,
          draftSlug,
          draftBody,
        ]) {
          expect(combinedPublicPayload).not.toContain(secretMarker);
        }

        await callMcpTool(handler, 10, 'update_profile', {
          howIWork: 'Boil the ocean within scope and prove every gate.',
        });
        await callMcpTool(handler, 11, 'manage_role', {
          operation: 'edit',
          id: 'role-public',
          standardTitle: 'Staff Software Engineer',
        });
        await callMcpTool(handler, 12, 'manage_fact', {
          operation: 'add',
          id: 'fact-post-public',
          projectId: 'proj-public',
          text: postUpgradePublicFact,
          tier: 'impact',
          private: false,
        });
        await callMcpTool(handler, 13, 'manage_fact', {
          operation: 'add',
          id: 'fact-post-private',
          projectId: 'proj-public',
          text: postUpgradePrivateFact,
          tier: 'ops',
          private: true,
        });
        const newJob = await callMcpTool(handler, 14, 'manage_job', {
          operation: 'add',
          company: 'Northstar Systems',
          title: 'Principal Distributed Systems Engineer',
          place: 'New York, NY',
          posting: 'Design durable SQLite state machines.',
        });
        expect(typeof newJob['id']).toBe('string');
        await callMcpTool(handler, 15, 'manage_reference', {
          operation: 'add',
          id: 'ref-post-upgrade',
          name: 'Jordan Lee',
          title: 'VP Engineering',
          employer: 'Quillfeather Systems',
          email: 'PRIVATE_REF_EMAIL_9911@example.test',
        });

        const updatedBank = await callMcpTool(handler, 16, 'get_bank', { includePrivate: true });
        expect(stringListOf(updatedBank['facts'], 'text')).toEqual(
          expect.arrayContaining([postUpgradePublicFact, postUpgradePrivateFact]),
        );

        const [pubBankAfter, pubProfileAfter, pubRefsAfter] = await Promise.all([
          handler(new Request('http://space/public/bank')).then((r) => r.text()),
          handler(new Request('http://space/public/profile')).then((r) => r.text()),
          handler(new Request('http://space/public/references')).then((r) => r.text()),
        ]);
        expect(pubBankAfter).toContain(postUpgradePublicFact);
        expect(pubProfileAfter).toContain('Boil the ocean within scope and prove every gate.');
        expect(pubRefsAfter).toContain('Jordan Lee');
        expect(pubBankAfter).not.toContain(postUpgradePrivateFact);
        expect(pubBankAfter).not.toContain(privateFactText);
        expect(pubRefsAfter).not.toContain('PRIVATE_REF_EMAIL_9911@example.test');
      } finally {
        await dispose();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
