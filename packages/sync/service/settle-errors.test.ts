import { Database as SqliteFile } from 'bun:sqlite';
import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { SqliteClient } from '@effect/sql-sqlite-bun';
import { syncCounters } from '@repo/sync/repo/schema';
import { passingFailure } from '@repo/sync/service/settle';
import { guardedDatabase } from '@repo/sync/testing/database';
import { Effect } from 'effect';
import { SqlError } from 'effect/sql';

/** A folder of its own for the database files of this test, deleted at the end. */
const folder = mkdtempSync(path.join(tmpdir(), 'settle-errors-'));
afterAll(() => {
  rmSync(folder, { recursive: true, force: true });
});

/** A database file with the counters table, in WAL mode, as the SQLite client opens it. */
function databaseFile(name: string) {
  const filename = path.join(folder, `${name}.sqlite`);
  const file = new SqliteFile(filename);
  file.run('pragma journal_mode = wal');
  file.run(
    'create table sync_counters (organization_id text primary key, next_sync_id integer not null)',
  );
  file.run("insert into sync_counters values ('org-a', 1)");
  return { filename, file };
}

/** The failure of one insert of a counter through the SQLite driver, which waits for no lock. */
const failureOf = (filename: string, organizationId: string) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* guardedDatabase();
      return yield* db
        .transaction((tx) => tx.insert(syncCounters).values({ organizationId, nextSyncId: 1 }))
        .pipe(Effect.flip);
    }).pipe(Effect.provide(SqliteClient.layer({ filename, busyTimeout: 0 }))),
  );

test('SQLite: a database that another writer holds is a failure that passes', async () => {
  const { filename, file } = databaseFile('busy');
  file.run('begin immediate');
  const failure = await failureOf(filename, 'org-b');
  file.run('rollback');
  file.close();
  expect(failure instanceof SqlError.SqlError ? failure.reason._tag : failure).toBe(
    'LockTimeoutError',
  );
  expect(passingFailure(failure)).toBe(true);
});

test('SQLite: a broken constraint is a failure that does not pass', async () => {
  const { filename, file } = databaseFile('constraint');
  file.close();
  expect(passingFailure(await failureOf(filename, 'org-a'))).toBe(false);
});
