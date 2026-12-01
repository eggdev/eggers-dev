import { expect, test } from 'bun:test';

import { defineContract } from '@repo/sync/contract/define';
import { organizationGroup } from '@repo/sync/contract/engine-groups';
import { record } from '@repo/sync/contract/record';
import { syncRecords } from '@repo/sync/repo/schema';
import { Database, inJson } from '@repo/sync/service/database';
import { EventLog, eventLog } from '@repo/sync/service/event-log';
import { DatabaseTest } from '@repo/sync/testing/database';
import type { Change } from '@repo/sync/types/protocol';
import { inArray, sql } from 'drizzle-orm';
import { Cause, Effect, Exit, Layer } from 'effect';

const cardRecord = record('Card', {
  fields: { id: 'string', title: 'string' },
  groups: [organizationGroup.ofScope],
});
const cards = defineContract('cards', { records: [cardRecord], commands: [], loads: [] });

const run = <A, E>(program: Effect.Effect<A, E, Database | EventLog>) =>
  Effect.runPromiseExit(
    program.pipe(Effect.provide(Layer.provideMerge(eventLog([cards]), DatabaseTest()))),
  );

/** The message of the defect of a failed exit, or `undefined` when it succeeded. */
const defectOf = (exit: Exit.Exit<unknown, unknown>) =>
  Exit.isFailure(exit) ? String(Cause.squash(exit.cause)) : undefined;

/** `count` IDs that no record has. */
const ids = (count: number) => Array.from({ length: count }, (_, index) => `id-${index}`);

test('the test database refuses a statement with 101 parameters, as a Durable Object does', async () => {
  const exit = await run(
    Effect.gen(function* () {
      const db = yield* Database;
      return yield* db
        .select()
        .from(syncRecords)
        .where(inArray(syncRecords.recordId, ids(101)));
    }),
  );
  expect(defectOf(exit)).toContain('too many SQL variables');
});

test('the test database runs a statement with 100 parameters', async () => {
  const exit = await run(
    Effect.gen(function* () {
      const db = yield* Database;
      return yield* db
        .select()
        .from(syncRecords)
        .where(inArray(syncRecords.recordId, ids(100)));
    }),
  );
  expect(exit).toEqual(Exit.succeed([]));
});

test('a list as one JSON parameter binds one parameter, whatever its length', async () => {
  const exit = await run(
    Effect.gen(function* () {
      const db = yield* Database;
      return yield* db
        .select()
        .from(syncRecords)
        .where(inJson(syncRecords.recordId, ids(1000)));
    }),
  );
  expect(exit).toEqual(Exit.succeed([]));
});

test('the test database refuses a value over 2 MB, as a Durable Object does', async () => {
  const exit = await run(
    Effect.gen(function* () {
      const db = yield* Database;
      return yield* db.get(sql`select length(${'x'.repeat(2 * 1024 * 1024 + 1)}) as size`);
    }),
  );
  expect(defectOf(exit)).toContain('string or blob too big');
});

test('the test database refuses a row over 2 MB, even when each of its values is smaller', async () => {
  const half = 'x'.repeat(1024 * 1024 + 1);
  const exit = await run(
    Effect.gen(function* () {
      const db = yield* Database;
      return yield* db.get(sql`select length(${half}) + length(${half}) as size`);
    }),
  );
  expect(defectOf(exit)).toContain('row too big');
});

test('a commit of 200 changes stays under the limit: the record state goes in chunks', async () => {
  const exit = await run(
    Effect.gen(function* () {
      const log = yield* EventLog;
      const db = yield* Database;
      const changes = ids(200).map((id): Change => ({
        model: 'Card',
        id,
        action: 'upsert',
        data: { id, title: id },
        groups: ['org:a'],
      }));
      yield* log.commit('org-a', 't1', () => Effect.succeed(changes));
      // A second commit of the same records reads their state back with one JSON parameter.
      yield* log.commit('org-a', 't2', () => Effect.succeed(changes));
      return (yield* db.select({ syncId: syncRecords.syncId }).from(syncRecords)).map(
        (row) => row.syncId,
      );
    }),
  );
  expect(exit).toEqual(Exit.succeed(Array.from({ length: 200 }, () => 2)));
});
