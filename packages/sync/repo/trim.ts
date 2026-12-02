import { syncEvents, syncRecords, syncTransactions } from '@repo/sync/repo/schema';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { eq, min, sql } from 'drizzle-orm';
import { Effect } from 'effect';

/** The oldest sync ID that the log of an organization still holds, or 0 when it holds none. */
export function oldestOf(db: DrizzleDatabase, organizationId: string) {
  return db
    .select({ oldest: min(syncEvents.syncId) })
    .from(syncEvents)
    .where(eq(syncEvents.organizationId, organizationId))
    .pipe(Effect.map((rows) => rows[0]?.oldest ?? 0));
}

/**
 * The bound of the trim in each organization: `upto`, the newest event
 * written at or before `before`, and `head`, its newest event. "At" counts:
 * an event of the same millisecond as the cut is no newer than it, so a
 * trim right after a commit sees that commit as written before it.
 */
const bound = (before: Date) =>
  sql`bound as (
    select organization_id,
      max(sync_id) filter (where created_at <= ${before.getTime()}) as upto,
      max(sync_id) as head
    from ${syncEvents}
    group by organization_id
  )`;

/**
 * Trims the log of each organization. It deletes each event up to the newest
 * one written at or before `before`, so the log keeps one run of sync IDs with no
 * gap. A cut by time alone could leave a gap if an event got its time before
 * an older sync ID committed. The newest event of each organization stays,
 * so its head stays right. In the same transaction, it first moves the
 * transaction ID of each event it deletes to `sync_transactions`, so a
 * transaction that a client sends again still applies once. SQLite has no
 * delete in a CTE, so the move and the delete are two statements over one
 * bound. Then it deletes each record marked deleted whose last change is
 * older than the oldest event kept. A client that missed that delete is
 * behind the log, and loads again from 0.
 */
export function trimLog(db: DrizzleDatabase, before: Date) {
  return db.transaction((tx) =>
    Effect.gen(function* () {
      yield* tx.run(
        sql`with ${bound(before)}
          insert into ${syncTransactions} (organization_id, transaction_id, sync_id, created_at)
          select event.organization_id, event.transaction_id, event.sync_id, event.created_at
          from ${syncEvents} as event
            join bound on bound.organization_id = event.organization_id
          where event.sync_id <= bound.upto
            and event.sync_id < bound.head
            and event.transaction_id is not null
          on conflict do nothing`,
      );
      yield* tx.run(
        sql`with ${bound(before)}
          delete from ${syncEvents}
          where exists (
            select 1 from bound
            where bound.organization_id = ${syncEvents}.organization_id
              and ${syncEvents}.sync_id <= bound.upto
              and ${syncEvents}.sync_id < bound.head
          )`,
      );
      yield* tx.run(
        sql`delete from ${syncRecords}
          where ${syncRecords}.deleted = 1
            and ${syncRecords}.sync_id < (
              select min(event.sync_id) from ${syncEvents} as event
              where event.organization_id = ${syncRecords}.organization_id
            )`,
      );
    }),
  );
}
