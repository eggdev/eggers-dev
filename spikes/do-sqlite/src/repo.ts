import type { Change, Delta } from '@repo/sync/types/protocol';
import { and, asc, eq, gt, sql } from 'drizzle-orm';
import { Effect } from 'effect';

import type { DrizzleDatabase } from './database';
import { chatDays, syncCounters, syncEvents } from './schema';

/**
 * Appends one event inside the transaction it is given. SQLite has one
 * writer, and a Durable Object runs one transaction at a time, so the counter
 * needs no `FOR UPDATE`.
 */
export function appendEvent(
  tx: DrizzleDatabase,
  organizationId: string,
  transactionId: string | null,
  changes: ReadonlyArray<Change>,
  now: Date,
) {
  return Effect.gen(function* () {
    yield* tx.insert(syncCounters).values({ organizationId, nextSyncId: 1 }).onConflictDoNothing();
    const [counter] = yield* tx
      .select()
      .from(syncCounters)
      .where(eq(syncCounters.organizationId, organizationId));
    const syncId = counter?.nextSyncId ?? 1;
    yield* tx
      .update(syncCounters)
      .set({ nextSyncId: syncId + 1 })
      .where(eq(syncCounters.organizationId, organizationId));
    const groups = [...new Set(changes.flatMap((change) => change.groups))];
    yield* tx
      .insert(syncEvents)
      .values({ organizationId, syncId, transactionId, changes, groups, createdAt: now });
    return syncId;
  });
}

/** The spike's commit: one transaction. `fail` rolls it back after the writes. */
export function commit(
  db: DrizzleDatabase,
  organizationId: string,
  transactionId: string,
  changes: ReadonlyArray<Change>,
  fail = false,
) {
  return db.transaction((tx) =>
    Effect.gen(function* () {
      const syncId = yield* appendEvent(tx, organizationId, transactionId, changes, new Date());
      // A yield to the event loop inside the transaction, as a server change may do.
      yield* Effect.sleep('5 millis');
      if (fail) {
        return yield* Effect.fail('The spike asked for a rollback.' as const);
      }
      return syncId;
    }),
  );
}

/** The events after `lastSyncId` that touch one of `groups`: `arrayOverlaps` as `json_each`. */
export function eventsAfter(
  db: DrizzleDatabase,
  organizationId: string,
  lastSyncId: number,
  groups: ReadonlyArray<string>,
) {
  return db
    .select()
    .from(syncEvents)
    .where(
      and(
        eq(syncEvents.organizationId, organizationId),
        gt(syncEvents.syncId, lastSyncId),
        sql`exists (select 1 from json_each(${syncEvents.groups}) where value in ${[...groups]})`,
      ),
    )
    .orderBy(asc(syncEvents.syncId))
    .pipe(
      Effect.map((rows) =>
        rows.map((row): Delta => ({
          syncId: row.syncId,
          transactionId: row.transactionId,
          changes: row.changes,
        })),
      ),
    );
}

/** Counts one public chat of `day`, unless the day is at `cap`. One statement, so it is atomic. */
export function countChat(db: DrizzleDatabase, day: string, cap: number) {
  return db
    .insert(chatDays)
    .values({ day, chats: 1 })
    .onConflictDoUpdate({
      target: chatDays.day,
      set: { chats: sql`${chatDays.chats} + 1` },
      setWhere: sql`${chatDays.chats} < ${cap}`,
    })
    .returning({ chats: chatDays.chats })
    .pipe(Effect.map((rows) => rows.length > 0));
}
