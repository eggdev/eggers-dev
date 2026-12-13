import { syncCounters, syncEvents, syncRecords, syncTransactions } from '@repo/sync/repo/schema';
import { inChunks, overlapsJson, rowsPerInsert } from '@repo/sync/service/database';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import type { Change, Delta } from '@repo/sync/types/protocol';
import { and, asc, eq, gt, max, sql } from 'drizzle-orm';
import { Effect } from 'effect';

/**
 * The sync ID of a transaction that the server applied, so a transaction that
 * a client sends again applies once. Its event holds it, or, once the trim
 * deleted that event, `sync_transactions` does. One statement reads both, so
 * a trim that runs at the same time cannot hide it.
 */
export function findTransaction(
  db: DrizzleDatabase,
  organizationId: string,
  transactionId: string,
) {
  return db
    .select({ syncId: syncEvents.syncId })
    .from(syncEvents)
    .where(
      and(
        eq(syncEvents.organizationId, organizationId),
        eq(syncEvents.transactionId, transactionId),
      ),
    )
    .unionAll(
      db
        .select({ syncId: syncTransactions.syncId })
        .from(syncTransactions)
        .where(
          and(
            eq(syncTransactions.organizationId, organizationId),
            eq(syncTransactions.transactionId, transactionId),
          ),
        ),
    )
    .pipe(Effect.map((rows) => rows[0]?.syncId));
}

const emptyChanges: ReadonlyArray<Change> = [];

/** Returns whether `transactionId` has committed and its stored changes when still in `sync_events`. */
export function findTransactionChanges(
  db: DrizzleDatabase,
  organizationId: string,
  transactionId: string,
) {
  return Effect.gen(function* () {
    const [event] = yield* db
      .select({ changes: syncEvents.changes })
      .from(syncEvents)
      .where(
        and(
          eq(syncEvents.organizationId, organizationId),
          eq(syncEvents.transactionId, transactionId),
        ),
      );
    if (event) {
      return { committed: true as const, changes: event.changes };
    }
    const trimmed = yield* findTransaction(db, organizationId, transactionId);
    return trimmed === undefined
      ? { committed: false as const, changes: emptyChanges }
      : { committed: true as const, changes: emptyChanges };
  });
}

/** Returns the latest live record's stored data and committing transaction ID, surviving log trims. */
export function findRecordCommit(
  db: DrizzleDatabase,
  organizationId: string,
  model: string,
  recordId: string,
) {
  return Effect.gen(function* () {
    const [record] = yield* db
      .select({
        syncId: syncRecords.syncId,
        data: syncRecords.data,
        deleted: syncRecords.deleted,
      })
      .from(syncRecords)
      .where(
        and(
          eq(syncRecords.organizationId, organizationId),
          eq(syncRecords.model, model),
          eq(syncRecords.recordId, recordId),
        ),
      );
    if (!record || record.deleted) {
      return;
    }
    const [live] = yield* db
      .select({ transactionId: syncEvents.transactionId })
      .from(syncEvents)
      .where(
        and(eq(syncEvents.organizationId, organizationId), eq(syncEvents.syncId, record.syncId)),
      );
    if (live) {
      return { transactionId: live.transactionId ?? undefined, data: record.data };
    }
    const [trimmed] = yield* db
      .select({ transactionId: syncTransactions.transactionId })
      .from(syncTransactions)
      .where(
        and(
          eq(syncTransactions.organizationId, organizationId),
          eq(syncTransactions.syncId, record.syncId),
        ),
      );
    return { transactionId: trimmed?.transactionId, data: record.data };
  });
}

/** One key for each record of an organization. */
const recordKey = (change: { readonly model: string; readonly id: string }) =>
  `${change.model}\u0000${change.id}`;

/**
 * The groups of each record before this event, from its stored state. A
 * deleted record had none. The keys go in as one JSON parameter of
 * `[model, id]` pairs, so an event of any size binds three parameters.
 */
function groupsBefore(db: DrizzleDatabase, organizationId: string, changes: ReadonlyArray<Change>) {
  const keys = [...new Map(changes.map((change) => [recordKey(change), change])).values()];
  if (keys.length === 0) {
    return Effect.succeed(new Map<string, ReadonlyArray<string>>());
  }
  const pairs = JSON.stringify(keys.map((change) => [change.model, change.id]));
  return db
    .select({
      model: syncRecords.model,
      recordId: syncRecords.recordId,
      groups: syncRecords.groups,
      deleted: syncRecords.deleted,
    })
    .from(syncRecords)
    .where(
      and(
        eq(syncRecords.organizationId, organizationId),
        sql`exists (select 1 from json_each(${pairs}) as pair
          where pair.value ->> 0 = ${syncRecords.model} and pair.value ->> 1 = ${syncRecords.recordId})`,
      ),
    )
    .pipe(
      Effect.map(
        (rows) =>
          new Map(
            rows.map((row) => [
              recordKey({ model: row.model, id: row.recordId }),
              row.deleted ? [] : row.groups,
            ]),
          ),
      ),
    );
}

/**
 * Each change with the groups that its record leaves: the groups it was in
 * before, and is not in after. The changes of one event apply in order, so a
 * second change of a record leaves the groups of the first. The map ends with
 * the groups of each record after the event.
 */
function withLeft(changes: ReadonlyArray<Change>, groups: Map<string, ReadonlyArray<string>>) {
  return changes.map((change): Change => {
    const key = recordKey(change);
    const left = (groups.get(key) ?? []).filter((group) => !change.groups.includes(group));
    groups.set(key, change.action === 'delete' ? [] : change.groups);
    const { left: _given, ...rest } = change;
    return left.length ? { ...rest, left } : rest;
  });
}

/**
 * Writes the last state of each record that the changes touch. The last
 * change of a record wins. A row binds 7 parameters, so the rows go in chunks
 * of 14, under the 100 of one statement.
 */
function saveRecords(
  db: DrizzleDatabase,
  organizationId: string,
  syncId: number,
  changes: ReadonlyArray<Change>,
) {
  const last = new Map(changes.map((change) => [recordKey(change), change]));
  const rows = [...last.values()].map((change) => ({
    organizationId,
    model: change.model,
    recordId: change.id,
    groups: [...change.groups],
    syncId,
    data: change.data,
    deleted: change.action === 'delete',
  }));
  return inChunks(rows, rowsPerInsert(syncRecords), (chunk) =>
    db
      .insert(syncRecords)
      .values([...chunk])
      .onConflictDoUpdate({
        target: [syncRecords.organizationId, syncRecords.model, syncRecords.recordId],
        set: {
          groups: sql`excluded.groups`,
          syncId: sql`excluded.sync_id`,
          data: sql`excluded.data`,
          deleted: sql`excluded.deleted`,
        },
      }),
  );
}

/**
 * Appends one event. Run it inside the transaction that wrote the changes.
 * SQLite has one writer, and the Durable Object runs one transaction at a
 * time, so two writes in one organization get sync IDs in commit order with
 * no row lock. It reads the stored state of each record, so each change
 * names the groups that its record leaves, and it writes the new state. The event's groups are the groups of
 * all its changes, with the groups that they leave, so the clients of an old
 * group find the event. It returns the changes as stored.
 */
export function appendEvent(
  db: DrizzleDatabase,
  organizationId: string,
  transactionId: string | null,
  given: ReadonlyArray<Change>,
) {
  return Effect.gen(function* () {
    yield* db.insert(syncCounters).values({ organizationId, nextSyncId: 1 }).onConflictDoNothing();
    const [counter] = yield* db
      .select()
      .from(syncCounters)
      .where(eq(syncCounters.organizationId, organizationId));
    const syncId = counter?.nextSyncId ?? 1;
    yield* db
      .update(syncCounters)
      .set({ nextSyncId: syncId + 1 })
      .where(eq(syncCounters.organizationId, organizationId));
    const changes = withLeft(given, yield* groupsBefore(db, organizationId, given));
    yield* saveRecords(db, organizationId, syncId, changes);
    const groups = [
      ...new Set(changes.flatMap((change) => [...change.groups, ...(change.left ?? [])])),
    ];
    yield* db.insert(syncEvents).values({ organizationId, syncId, transactionId, changes, groups });
    return { syncId, changes };
  });
}

/** The newest sync ID of an organization, or 0 when its log is empty. */
export function headOf(db: DrizzleDatabase, organizationId: string) {
  return db
    .select({ head: max(syncEvents.syncId) })
    .from(syncEvents)
    .where(eq(syncEvents.organizationId, organizationId))
    .pipe(Effect.map((rows) => rows[0]?.head ?? 0));
}

/** The delta of each event row, with every change it stores. */
function deltasOf(
  rows: ReadonlyArray<{
    syncId: number;
    transactionId: string | null;
    changes: ReadonlyArray<Change>;
  }>,
): ReadonlyArray<Delta> {
  return rows.map((row) => ({
    syncId: row.syncId,
    transactionId: row.transactionId,
    changes: row.changes,
  }));
}

/**
 * Up to `limit` events after `lastSyncId` that touch `groups`, oldest first,
 * with every change they store. `last` is the sync ID of the last event read,
 * so the next page starts after it. The client's groups go in as one JSON
 * parameter. The caller picks what a client sees.
 */
export function eventsAfter(
  db: DrizzleDatabase,
  organizationId: string,
  lastSyncId: number,
  groups: ReadonlySet<string>,
  limit: number,
) {
  return db
    .select()
    .from(syncEvents)
    .where(
      and(
        eq(syncEvents.organizationId, organizationId),
        gt(syncEvents.syncId, lastSyncId),
        overlapsJson(syncEvents.groups, groups),
      ),
    )
    .orderBy(asc(syncEvents.syncId))
    .limit(limit)
    .pipe(
      Effect.map((rows) => ({
        deltas: deltasOf(rows),
        last: rows.at(-1)?.syncId,
        full: rows.length === limit,
      })),
    );
}

/**
 * Up to `limit` events of an organization after `lastSyncId`, oldest first,
 * whatever their groups. The live reader of each process reads the new events
 * with it. `last` is the sync ID of the last event read.
 */
export function eventsSince(
  db: DrizzleDatabase,
  organizationId: string,
  lastSyncId: number,
  limit: number,
) {
  return db
    .select()
    .from(syncEvents)
    .where(and(eq(syncEvents.organizationId, organizationId), gt(syncEvents.syncId, lastSyncId)))
    .orderBy(asc(syncEvents.syncId))
    .limit(limit)
    .pipe(
      Effect.map((rows) => ({
        deltas: deltasOf(rows),
        last: rows.at(-1)?.syncId,
        full: rows.length === limit,
      })),
    );
}
