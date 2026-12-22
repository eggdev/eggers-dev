import { Database as SqliteDatabase } from 'bun:sqlite';
import { expect, test } from 'bun:test';

import { migrations } from '@repo/bank/repo/migrations';
import * as BankServer from '@repo/bank/runtime/server.server';
import * as SyncDb from '@repo/sync/service/database';
import * as Migrations from '@repo/sync/service/migrations';
import * as DatabaseTesting from '@repo/sync/testing/database';
import { Effect } from 'effect';

/*
 * A row stored before a migration reads as the migration means once it runs.
 */

/** A database in memory with the migrations before `name` run, and a function that runs the rest. */
function migratedUpTo(name: string) {
  const db = new SqliteDatabase(':memory:');
  const run = (sql: string) => {
    for (const statement of Migrations.splitSqlStatements(sql)) {
      db.run(statement);
    }
  };
  const position = migrations.findIndex((migration) => migration.legacyName === name);
  expect(position).toBeGreaterThan(0);
  for (const { sql } of migrations.slice(0, position)) {
    run(sql);
  }
  const rest = () => {
    for (const { sql } of migrations.slice(position)) {
      run(sql);
    }
  };
  return { db, rest };
}

test('a role row stored before the kind column reads as a job once the migration runs', () => {
  const { db, rest } = migratedUpTo('20261202202955_role_kind');
  db.run(
    "INSERT INTO bank_roles (id, organization_id, employer, created_at, updated_at) VALUES ('r-old', 'org', 'Quillfeather Systems', 0, 0)",
  );
  rest();
  expect(db.query('SELECT kind FROM bank_roles').all()).toEqual([{ kind: 'job' }]);
  db.close();
});

test("a fact row stored before the source column reads as the owner's once the migration runs", () => {
  const { db, rest } = migratedUpTo('20261208211952_agent_stats');
  db.run(
    "INSERT INTO bank_facts (id, organization_id, project_id, text, created_at, updated_at) VALUES ('f-old', 'org', 'p', 'Cut build time by 40%', 0, 0)",
  );
  rest();
  expect(db.query('SELECT source FROM bank_facts').all()).toEqual([{ source: 'owner' }]);
  db.close();
});

test('a role and a fact stored before the resume marks read as not marked once the migration runs', () => {
  const { db, rest } = migratedUpTo('20261210151615_resume_meta');
  db.run(
    "INSERT INTO bank_roles (id, organization_id, employer, created_at, updated_at) VALUES ('r-old', 'org', 'OpenSlate', 0, 0)",
  );
  db.run(
    "INSERT INTO bank_facts (id, organization_id, project_id, text, created_at, updated_at) VALUES ('f-old', 'org', 'p', 'Cut build time by 40%', 0, 0)",
  );
  rest();
  expect(db.query('SELECT resume_role, employer FROM bank_roles').all()).toEqual([
    { resume_role: '', employer: 'OpenSlate' },
  ]);
  expect(db.query('SELECT tier, text FROM bank_facts').all()).toEqual([
    { tier: '', text: 'Cut build time by 40%' },
  ]);
  db.close();
});

test('the bundled migrator resumes from legacy journal entries and is safe to rerun', async () => {
  const legacyNames = [
    '20261201022857_init',
    '20261201164927_role_website',
    '20261201182134_technologies',
    '20261202040112_credentials_and_coach',
    '20261202202955_role_kind',
    '20261208211952_agent_stats',
    '20261210151615_resume_meta',
  ];
  expect(migrations.map(({ legacyName }) => legacyName ?? '')).toEqual(legacyNames);

  const { journal, role } = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* SyncDb.Database;
      yield* db.unsafe(
        `CREATE TABLE __migrations_bank (
          id INTEGER PRIMARY KEY AUTOINCREMENT, hash TEXT NOT NULL,
          created_at NUMERIC, name TEXT, applied_at TEXT
        )`,
      );
      for (const migration of migrations.slice(0, -1)) {
        for (const statement of Migrations.splitSqlStatements(migration.sql)) {
          yield* db.unsafe(statement);
        }
        yield* db.unsafe(`INSERT INTO __migrations_bank (hash, name) VALUES (?, ?)`, [
          'legacy',
          migration.legacyName ?? migration.name,
        ]);
      }
      yield* db.unsafe(
        `INSERT INTO bank_roles (id, organization_id, is_private, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)`,
        ['r-old', 'org', 1, 1_765_000_000_123, 1_765_000_000_456],
      );
      yield* BankServer.migrateBank(db);
      yield* BankServer.migrateBank(db);
      const entries = yield* db.unsafe<{ readonly name: string }>(
        `SELECT name FROM __migrations_bank ORDER BY id`,
      );
      const [stored] = yield* db.unsafe(
        `SELECT resume_role, is_private, created_at, updated_at FROM bank_roles`,
      );
      return { journal: entries, role: stored };
    }).pipe(Effect.provide(DatabaseTesting.DatabaseTest())),
  );
  expect(journal.map(({ name }) => name)).toEqual([
    ...legacyNames.slice(0, -1),
    '0007_resume_meta',
  ]);
  expect(role).toEqual({
    resume_role: '',
    is_private: 1,
    created_at: 1_765_000_000_123,
    updated_at: 1_765_000_000_456,
  });
});
