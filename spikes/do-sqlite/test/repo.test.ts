import { expect, test } from 'bun:test';

import { SqliteClient } from '@effect/sql-sqlite-bun';
import * as BunDrizzle from 'drizzle-orm/effect-sqlite-bun';
import { Effect, Layer } from 'effect';

import { Database, migrateAll } from '../src/database';
import { commit, countChat, eventsAfter } from '../src/repo';

/** A fresh in-memory SQLite for one test: the same schema, repo and migrator as the Durable Object. */
const DatabaseTest = Layer.effect(Database)(
  Effect.tap(BunDrizzle.makeWithDefaults(), (db) => Effect.orDie(migrateAll(db))),
).pipe(Layer.provide(SqliteClient.layer({ filename: ':memory:' })));

const run = <A, E>(program: Effect.Effect<A, E, Database>) =>
  Effect.runPromise(program.pipe(Effect.provide(DatabaseTest)));

const note = (id: string, group: string) => ({
  model: 'Note',
  id,
  action: 'upsert' as const,
  data: { id },
  groups: [group],
});

test('a commit appends events in order, and a failed one rolls back whole', async () => {
  const result = await run(
    Effect.gen(function* () {
      const db = yield* Database;
      const first = yield* commit(db, 'owner', 't1', [note('a', 'org:owner')]);
      const failed = yield* commit(db, 'owner', 't2', [note('b', 'org:owner')], true).pipe(
        Effect.flip,
      );
      const second = yield* commit(db, 'owner', 't3', [note('c', 'space:1')]);
      return {
        first,
        failed,
        second,
        org: yield* eventsAfter(db, 'owner', 0, ['org:owner']),
        both: yield* eventsAfter(db, 'owner', 0, ['org:owner', 'space:1']),
      };
    }),
  );
  expect(result.first).toBe(1);
  expect(result.failed).toBe('The spike asked for a rollback.');
  // The rollback gave sync ID 2 back, so the log has no gap.
  expect(result.second).toBe(2);
  expect(result.org.map((delta) => delta.transactionId)).toEqual(['t1']);
  expect(result.both.map((delta) => delta.syncId)).toEqual([1, 2]);
  expect(result.both[0]?.changes[0]?.data).toEqual({ id: 'a' });
});

test('the daily chat cap stops at its number', async () => {
  const taken = await run(
    Effect.gen(function* () {
      const db = yield* Database;
      const results: Array<boolean> = [];
      for (let index = 0; index < 4; index += 1) {
        results.push(yield* countChat(db, '2026-11-30', 3));
      }
      return results;
    }),
  );
  expect(taken).toEqual([true, true, true, false]);
});
