import { expect, test } from 'bun:test';

import { defineContract } from '@repo/sync/contract/define';
import { organizationGroup } from '@repo/sync/contract/engine-groups';
import { record } from '@repo/sync/contract/record';
import { syncEvents, syncRecords } from '@repo/sync/repo/schema';
import { Database } from '@repo/sync/service/database';
import { EventLog, eventLog } from '@repo/sync/service/event-log';
import { DatabaseTest } from '@repo/sync/testing/database';
import type { Change } from '@repo/sync/types/protocol';
import { Effect, Layer } from 'effect';
import type { Context } from 'effect';

/**
 * The last state of each record in `sync_records`, and the groups that a
 * change names as left. The log keeps it in the transaction of each event.
 */

/** A card of the organization, so each change of `Card` fits a declared record. */
const cardRecord = record('Card', {
  fields: { id: 'string', title: 'string' },
  groups: [organizationGroup.ofScope],
});
const cards = defineContract('cards', { records: [cardRecord], commands: [], loads: [] });

const change = (id: string, groups: ReadonlyArray<string>): Change => ({
  model: 'Card',
  id,
  action: 'upsert',
  data: { id, title: id },
  groups,
});

/** The stored state of each record, sorted by ID, without the organization. */
const recordRows = (db: Context.Service.Shape<typeof Database>) =>
  db
    .select()
    .from(syncRecords)
    .pipe(
      Effect.map((rows) =>
        rows
          .toSorted((a, b) => a.recordId.localeCompare(b.recordId))
          .map(({ recordId, groups, syncId, data, deleted }) => ({
            recordId,
            groups: groups.toSorted(),
            syncId,
            data,
            deleted,
          })),
      ),
    );

/** The groups that each change of each event left, and the groups of the event, in log order. */
const eventRows = (db: Context.Service.Shape<typeof Database>) =>
  db
    .select({ changes: syncEvents.changes, groups: syncEvents.groups })
    .from(syncEvents)
    .orderBy(syncEvents.organizationId, syncEvents.syncId)
    .pipe(
      Effect.map((rows) =>
        rows.map(({ changes, groups }) => ({ left: changes.map((item) => item.left), groups })),
      ),
    );

/** Runs a program with the log and the database itself. */
function withDatabase<A, E>(program: Effect.Effect<A, E, EventLog | Database>) {
  return Effect.runPromise(
    program.pipe(Effect.provide(Layer.provideMerge(eventLog([cards]), DatabaseTest()))),
  );
}

test('a change that moves a record names the groups it left, and its event is indexed under them', async () => {
  const result = await withDatabase(
    Effect.gen(function* () {
      const log = yield* EventLog;
      const db = yield* Database;
      yield* log.commit('org-a', 't1', () => Effect.succeed([change('a', ['space:x', 'org:a'])]));
      yield* log.commit('org-a', 't2', () => Effect.succeed([change('a', ['space:y', 'org:a'])]));
      return { events: yield* eventRows(db), records: yield* recordRows(db) };
    }),
  );
  expect(result.events.map((event) => event.left)).toEqual([[undefined], [['space:x']]]);
  expect(result.events[1]?.groups.toSorted()).toEqual(['org:a', 'space:x', 'space:y']);
  expect(result.records).toEqual([
    {
      recordId: 'a',
      groups: ['org:a', 'space:y'],
      syncId: 2,
      data: { id: 'a', title: 'a' },
      deleted: false,
    },
  ]);
});

test('the record state follows each change of one event, and a delete marks it', async () => {
  const result = await withDatabase(
    Effect.gen(function* () {
      const log = yield* EventLog;
      const db = yield* Database;
      // Two changes of one record in one event: the second leaves the groups of the first.
      yield* log.commit('org-a', 't1', () =>
        Effect.succeed([
          change('a', ['space:x']),
          change('a', ['space:y']),
          change('b', ['space:x']),
        ]),
      );
      yield* log.commit('org-a', 't2', () =>
        Effect.succeed([{ ...change('b', ['space:x']), action: 'delete' as const }]),
      );
      const records = yield* recordRows(db);
      // A record that comes back after a delete left no group: its clients deleted it already.
      yield* log.commit('org-a', 't3', () => Effect.succeed([change('b', ['space:z'])]));
      return { records, left: (yield* eventRows(db)).map((event) => event.left) };
    }),
  );
  expect(result.left).toEqual([[undefined, ['space:x'], undefined], [undefined], [undefined]]);
  expect(result.records).toEqual([
    {
      recordId: 'a',
      groups: ['space:y'],
      syncId: 1,
      data: { id: 'a', title: 'a' },
      deleted: false,
    },
    { recordId: 'b', groups: ['space:x'], syncId: 2, data: { id: 'b', title: 'b' }, deleted: true },
  ]);
});
