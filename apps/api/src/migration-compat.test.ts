import { Database as BunSqlite } from 'bun:sqlite';
import { describe, expect, test } from 'bun:test';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import * as GithubSource2 from '@repo/bank/service/github-source';
import { Actors } from '@repo/identity/service/actors';
import { Owner } from '@repo/identity/service/owner';
import { ServiceTokens } from '@repo/identity/service/service-tokens';
import { ServiceTokenRefused } from '@repo/identity/types/service-token-refused';
import * as ApplyGuide from '@repo/jobs/service/apply-guide';
import * as HackerNews2 from '@repo/jobs/service/hacker-news';
import * as JobBoards2 from '@repo/jobs/service/job-boards';
import * as Pangram2 from '@repo/jobs/service/pangram';
import * as XPosts2 from '@repo/jobs/service/x-posts';
import { DecisionModel } from '@repo/model/service/decision-model';
import * as Model2 from '@repo/model/service/model';
import * as Spend from '@repo/model/service/spend';
import { DatabaseSqlite } from '@repo/sync/runtime/database-sqlite.server';
import { migrateSync } from '@repo/sync/runtime/migrate.server';
import { WakeLocal } from '@repo/sync/runtime/wake.server';
import * as Database2 from '@repo/sync/service/database';
import * as EventLog2 from '@repo/sync/service/event-log';
import * as Migrations from '@repo/sync/service/migrations';
import * as ServerPackageServer from '@repo/sync/service/server-package.server';
import * as Sessions from '@repo/sync/service/sessions';
import { SyncGroups } from '@repo/sync/service/sync-groups';
import { Effect, Layer, Stream } from 'effect';
import { HttpRouter } from 'effect/http';

import * as MigrationTables from '@/migration-compat-tables';
import { packages } from '@/packages';
import * as Server from '@/server';

const legacyBackupEnv = 'EGGERS_MIGRATION_BACKUP';

const { contracts, migrations } = ServerPackageServer.serverOf(packages);

function countRows(filename: string, requireAllTables = false): globalThis.Record<string, number> {
  const db = new BunSqlite(filename, { readonly: true });
  try {
    const out: globalThis.Record<string, number> = {};
    for (const table of MigrationTables.activeTables) {
      const exists = db
        .query("SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ?")
        .get(table);
      if (!exists && requireAllTables) {
        throw new Error(`Expected migrated table "${table}" to exist.`);
      }
      out[table] = exists
        ? (db.query<{ c: number }, []>(`SELECT COUNT(*) AS c FROM "${table}"`).get()?.c ?? 0)
        : 0;
    }
    return out;
  } finally {
    db.close();
  }
}

function seedLegacyDrizzleDb(filename: string, includeHeavyRows = false) {
  const db = new BunSqlite(filename);
  try {
    const execFile = (relPath: string) => {
      const sql = readFileSync(path.resolve(import.meta.dirname, '../../..', relPath), 'utf-8');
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
          [`hash-${idx}`, Date.now(), name, new Date().toISOString()],
        );
      }
    };

    execFile('packages/sync/repo/migrations/0001_init.sql');
    ensureJournal('sync', ['20261201022428_init']);

    execFile('packages/access/repo/migrations/0001_init.sql');
    ensureJournal('access', ['20261201022857_init']);

    execFile('packages/profile/repo/migrations/0001_init.sql');
    execFile('packages/profile/repo/migrations/0002_odd_thunderbolt_ross.sql');
    ensureJournal('profile', ['20261201022859_init', '20261218004831_odd_thunderbolt_ross']);

    execFile('packages/chat/repo/migrations/0001_init.sql');
    ensureJournal('chat', ['20261201022858_init']);

    for (const rel of [
      'packages/bank/repo/migrations/0001_init.sql',
      'packages/bank/repo/migrations/0002_role_website.sql',
      'packages/bank/repo/migrations/0003_technologies.sql',
      'packages/bank/repo/migrations/0004_credentials_and_coach.sql',
      'packages/bank/repo/migrations/0005_role_kind.sql',
      'packages/bank/repo/migrations/0006_agent_stats.sql',
      'packages/bank/repo/migrations/0007_resume_meta.sql',
    ]) {
      execFile(rel);
    }
    ensureJournal('bank', [
      '20261201022857_init',
      '20261201164927_role_website',
      '20261201182134_technologies',
      '20261202040112_credentials_and_coach',
      '20261202202955_role_kind',
      '20261208211952_agent_stats',
      '20261210151615_resume_meta',
    ]);

    for (const [, rel] of MigrationTables.legacyJobsMigrations) {
      execFile(rel);
    }
    ensureJournal(
      'jobs',
      MigrationTables.legacyJobsMigrations.map(([name]) => name),
    );

    const now = Date.now();
    db.run(
      'INSERT INTO profiles (id, organization_id, name, headline, pitch, voice, email, phone, place, links, search_title, search_description, preview_image, show_in_search, updated_at, how_i_work) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        'profile-owner',
        'owner',
        'Ada',
        'Engineer',
        'Systems',
        '',
        '',
        '',
        '',
        '[]',
        '',
        '',
        '',
        1,
        now,
        '',
      ],
    );
    db.run(
      'INSERT INTO bank_roles (id, organization_id, employer, title, start, "end", is_private, created_at, updated_at, website, standard_title, location, legal_name, kind, resume_role) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        'role-1',
        'owner',
        'Acme',
        'Staff Engineer',
        '2023-01',
        '',
        0,
        now,
        now,
        '',
        '',
        '',
        '',
        'job',
        '',
      ],
    );
    db.run(
      'INSERT INTO bank_projects (id, organization_id, role_id, name, context, action, result, learning, is_private, created_at, updated_at, is_active, team_size, partners, reach) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        'proj-1',
        'owner',
        'role-1',
        'Search Rebuild',
        'Slow queries',
        'Added FTS5',
        '10x faster',
        'Index early',
        0,
        now,
        now,
        0,
        '',
        '',
        '',
      ],
    );
    db.run(
      'INSERT INTO jobs_companies (id, organization_id, name, board_url, last_read_at, last_posting_count, last_kept_count, last_problem, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ['comp-1', 'owner', 'Acme', 'https://boards.greenhouse.io/acme', null, 0, 0, '', now, now],
    );
    db.run(
      'INSERT INTO jobs_jobs (id, organization_id, company, title, place, posting, url, source, posting_key, company_id, stage, listed, read_state, read_problem, found_at, updated_at, posted_at, closes_at, workplace, employment, department, pay, stage_history, applied_at, applied_via, follow_up_at, notes, prompt_alerts, repost_count) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        'job-1',
        'owner',
        'Acme',
        'Principal Systems Engineer',
        'Remote',
        'Effect TypeScript SQLite FTS5',
        'https://acme.example/1',
        'typed',
        'k1',
        'comp-1',
        'Found',
        1,
        'done',
        '',
        now,
        now,
        null,
        null,
        '',
        '',
        '',
        '',
        '[]',
        null,
        '',
        null,
        '',
        '[]',
        0,
      ],
    );
    db.run(
      'INSERT INTO sync_records (organization_id, model, record_id, groups, sync_id, data, deleted) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        'owner',
        'Job',
        'job-1',
        '["org:owner"]',
        1,
        JSON.stringify({
          id: 'job-1',
          organizationId: 'owner',
          title: 'Principal Systems Engineer',
        }),
        0,
      ],
    );
    db.run(
      'INSERT INTO sync_records (organization_id, model, record_id, groups, sync_id, data, deleted) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        'owner',
        'JobContact',
        'jc-1',
        '["org:owner"]',
        2,
        JSON.stringify({ id: 'jc-1', organizationId: 'owner', jobId: 'job-1' }),
        0,
      ],
    );
    db.run(
      'INSERT INTO sync_records (organization_id, model, record_id, groups, sync_id, data, deleted) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        'owner',
        'Project',
        'proj-1',
        '["org:owner"]',
        3,
        JSON.stringify({ id: 'proj-1', organizationId: 'owner', name: 'Search Rebuild' }),
        0,
      ],
    );
    if (includeHeavyRows) {
      execFile('packages/jobs/repo/migrations/0014_company_apply_guides.sql');
      ensureJournal('jobs', ['20261221200155_nervous_shooting_star']);
      MigrationTables.seedHeavyAndAuxiliaryRows(db, now);
    }
  } finally {
    db.close();
  }
}

const emptyServicesFor = (organizationId: string) =>
  Layer.mergeAll(
    Layer.succeed(Actors)({
      fromHeaders: () => Effect.succeed({ userId: 'owner', organizationId }),
    }),
    Layer.succeed(Owner)({ organizationOf: () => Effect.succeed(organizationId) }),
    Layer.succeed(ServiceTokens)({
      actorFor: () => Effect.fail(new ServiceTokenRefused({ reason: 'not-set-up' })),
    }),
    Layer.succeed(GithubSource2.GithubSource)({
      configured: false,
      collect: () => Effect.die('unused'),
    }),
    Layer.succeed(JobBoards2.JobBoards)({
      readBoard: () => Effect.die('unused'),
      readPosting: () => Effect.die('unused'),
    }),
    Layer.succeed(ApplyGuide.CareersPages)({ readHtml: () => Effect.die('unused') }),
    Layer.succeed(HackerNews2.HackerNews)({
      latestThread: Effect.die('unused'),
      comments: () => Effect.die('unused'),
    }),
    Layer.succeed(XPosts2.XPosts)({ configured: false, search: () => Effect.die('unused') }),
    Layer.succeed(Pangram2.Pangram)({
      configured: false,
      check: () => Effect.die('unused'),
      checkBulk: () => Effect.die('unused'),
    }),
    Layer.succeed(Model2.Model)({
      connected: false,
      ask: () => Effect.die('unused'),
      chat: () => Stream.die('unused'),
    }),
    Layer.succeed(DecisionModel)({
      connected: false,
      decide: () => Effect.die('unused'),
      decideBatch: () => Effect.die('unused'),
    }),
    Layer.succeed(Spend.ModelSpend)({
      month: () => Effect.succeed({ spent: 0, held: 0, refused: false }),
      reserve: () => Effect.succeed(true),
      settle: () => Effect.void,
    }),
  );

async function runMigrationsAndVerify(filename: string, expectBackupRows: boolean) {
  const before = countRows(filename);
  const beforeSnapshot = MigrationTables.readSnapshotFromFile(filename, 'before', expectBackupRows);
  const probe = new BunSqlite(filename, { readonly: true });
  const orgRow = probe
    .query<{ organization_id: string }, []>(
      'SELECT organization_id FROM jobs_jobs GROUP BY organization_id ORDER BY COUNT(*) DESC LIMIT 1',
    )
    .get();
  probe.close();
  const orgId = orgRow?.organization_id ?? 'owner';
  const program = Effect.gen(function* () {
    const db = yield* Database2.Database;
    yield* migrateSync(db);
    for (const migrate of migrations) {
      yield* migrate(db);
    }
    const log = yield* EventLog2.EventLog;
    const pages = yield* Stream.runCollect(log.snapshot(orgId, `org:${orgId}`));
    const leaked = pages
      .flatMap((page) => page.deltas)
      .flatMap((delta) => delta.changes)
      .filter((entry) => MigrationTables.heavyModels.has(entry.model));
    expect(leaked).toEqual([]);

    const jobsFts = yield* db.unsafe<{ job_id: string }>(
      'SELECT job_id FROM jobs_jobs_fts LIMIT 5',
    );
    if ((before['jobs_jobs'] ?? 0) > 0) {
      expect(jobsFts.length).toBeGreaterThan(0);
    }
    const openingsFts = yield* db.unsafe<{ posting_id: string }>(
      'SELECT posting_id FROM jobs_board_openings_fts LIMIT 5',
    );
    if ((before['jobs_board_openings'] ?? 0) > 0) {
      expect(openingsFts.length).toBeGreaterThan(0);
    }
    const heavyInOrg = yield* db.unsafe<{ c: number }>(
      "SELECT COUNT(*) AS c FROM sync_records WHERE model IN ('Job','Fit','Resume','InterviewPrep','Contact','JobContact','BoardSummary','CompanyApplyGuide') AND groups LIKE '%org:%'",
    );
    expect(Number(heavyInOrg[0]?.c ?? 0)).toBe(0);
    const prepAsks = yield* db.unsafe<{ questions_to_ask: string }>(
      'SELECT questions_to_ask FROM jobs_interview_prep LIMIT 1',
    );
    if ((before['jobs_interview_prep'] ?? 0) > 0) {
      expect(prepAsks[0]?.questions_to_ask).toBe('[]');
    }
  });

  const dbLayer = DatabaseSqlite(filename);
  await Effect.runPromise(
    program.pipe(
      Effect.provide(
        Layer.provideMerge(
          EventLog2.eventLog(contracts, { rereadEvery: 'never' }),
          Layer.provideMerge(
            Layer.succeed(SyncGroups)({
              groupsFor: () => Effect.succeed({ eager: [`org:${orgId}`], lazy: [] }),
              canUse: () => Effect.succeed(true),
            }),
            dbLayer,
          ),
        ),
      ),
    ),
  );

  const after = countRows(filename, true);
  for (const table of MigrationTables.activeTables) {
    expect(after[table]).toBe(before[table]);
  }
  const afterSnapshot = MigrationTables.readSnapshotFromFile(filename, 'after', expectBackupRows);
  for (const table of MigrationTables.activeTables) {
    expect(afterSnapshot.rows[table]).toEqual(beforeSnapshot.rows[table] ?? []);
  }
  MigrationTables.assertAlertsBackfillSafe(
    beforeSnapshot.existingAlerts,
    afterSnapshot.existingAlerts,
  );

  // Exercise real HTTP routes against the migrated database via HttpRouter.toWebHandler.
  const { handler, dispose } = HttpRouter.toWebHandler(
    Server.spaceApi(DatabaseSqlite(filename), {
      sessions: Sessions.SessionsLive.pipe(Layer.provide(WakeLocal)),
      committed: Effect.void,
    }).pipe(Layer.provide(emptyServicesFor(orgId))),
    { disableLogger: true },
  );
  try {
    const jobsRes = await handler(new Request('http://studio.local/studio/query/jobs?limit=10'));
    expect(jobsRes.status).toBe(200);
    const jobsBody = (await jobsRes.json()) as { jobs: unknown[] };
    expect(jobsBody.jobs.length).toBeGreaterThan(0);

    const companiesRes = await handler(
      new Request('http://studio.local/studio/query/companies?limit=10'),
    );
    expect(companiesRes.status).toBe(200);
    const companiesBody = (await companiesRes.json()) as { companies: unknown[] };
    if (expectBackupRows) {
      expect(companiesBody.companies.length).toBeGreaterThan(0);
    }

    const publicBankRes = await handler(new Request('http://studio.local/public/bank'));
    expect(publicBankRes.status).toBe(200);
    const publicBankBody = (await publicBankRes.json()) as { bank: { roles: unknown[] } };
    expect(globalThis.Array.isArray(publicBankBody.bank.roles)).toBe(true);
    return {
      verifiedTables: MigrationTables.activeTables.length,
      jobsCount: jobsBody.jobs.length,
      companiesCount: companiesBody.companies.length,
    };
  } finally {
    await dispose();
  }
}

describe('legacy Drizzle SQLite migration compatibility', () => {
  test('upgrades a synthetic legacy Drizzle database with zero row loss', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'eggers-synth-'));
    try {
      const file = path.join(dir, 'legacy.sqlite');
      seedLegacyDrizzleDb(file);
      const summary = await runMigrationsAndVerify(file, false);
      expect(summary.verifiedTables).toBe(MigrationTables.activeTables.length);
      expect(summary.jobsCount).toBeGreaterThan(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test('preserves all 37 populated table rows and values across repeated idempotent migrations', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'eggers-heavy-'));
    try {
      const file = path.join(dir, 'legacy-heavy.sqlite');
      seedLegacyDrizzleDb(file, true);
      const seededCounts = countRows(file, true);
      for (const table of MigrationTables.activeTables) {
        expect(seededCounts[table]).toBeGreaterThan(0);
      }
      const first = await runMigrationsAndVerify(file, false);
      const second = await runMigrationsAndVerify(file, false);
      expect(first.verifiedTables).toBe(MigrationTables.activeTables.length);
      expect(second.verifiedTables).toBe(MigrationTables.activeTables.length);
      expect(second.jobsCount).toBe(first.jobsCount);
      expect(second.companiesCount).toBe(first.companiesCount);
      expect(MigrationTables.verifyCorruptionDetection(file)).toEqual({
        projectGroupsChanged: true,
        contactCompanyChanged: true,
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }

    const envBackup = process.env[legacyBackupEnv];
    if (envBackup) {
      if (!existsSync(envBackup)) {
        throw new Error(`${legacyBackupEnv} points to missing file: ${envBackup}`);
      }
      const dir2 = mkdtempSync(path.join(tmpdir(), 'eggers-backup-'));
      try {
        const copy = path.join(dir2, 'backup-copy.sqlite');
        copyFileSync(envBackup, copy);
        const summary = await runMigrationsAndVerify(copy, true);
        expect(summary.verifiedTables).toBe(MigrationTables.activeTables.length);
        expect(summary.jobsCount).toBeGreaterThan(0);
        expect(summary.companiesCount).toBeGreaterThan(0);
      } finally {
        rmSync(dir2, { recursive: true, force: true });
      }
    }
  });
});
