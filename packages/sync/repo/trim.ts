import * as Database from '@repo/sync/service/database';
import type { SqlDatabase } from '@repo/sync/service/database';
import { Effect } from 'effect';

/** The oldest sync ID that the log of an organization still holds, or 0 when empty. */
export function oldestOf(db: SqlDatabase, organizationId: string): Effect.Effect<number, unknown> {
  return db
    .unsafe<{ readonly oldest: unknown }>(
      `SELECT MIN(sync_id) AS oldest FROM sync_events WHERE organization_id = ?`,
      [organizationId],
    )
    .pipe(
      Effect.map((rows) =>
        rows[0]?.oldest === null || rows[0]?.oldest === undefined
          ? 0
          : Database.asNumber(rows[0].oldest),
      ),
    );
}

/**
 * Trims the event log up to the newest event at or before `before` while
 * retaining each organization's head event and preserving trimmed transaction
 * IDs in `sync_transactions`.
 */
export function trimLog(db: SqlDatabase, before: Date) {
  const cutoff = Database.toMs(before);
  return db.withTransaction(
    Effect.gen(function* () {
      yield* db.unsafe(
        `WITH bound AS (
           SELECT organization_id,
             MAX(sync_id) FILTER (WHERE created_at <= ?) AS upto,
             MAX(sync_id) AS head
           FROM sync_events
           GROUP BY organization_id
         )
         INSERT INTO sync_transactions (organization_id, transaction_id, sync_id, created_at)
         SELECT event.organization_id, event.transaction_id, event.sync_id, event.created_at
         FROM sync_events AS event
         JOIN bound ON bound.organization_id = event.organization_id
         WHERE event.sync_id <= bound.upto
           AND event.sync_id < bound.head
           AND event.transaction_id IS NOT NULL
         ON CONFLICT DO NOTHING`,
        [cutoff],
      );
      yield* db.unsafe(
        `WITH bound AS (
           SELECT organization_id,
             MAX(sync_id) FILTER (WHERE created_at <= ?) AS upto,
             MAX(sync_id) AS head
           FROM sync_events
           GROUP BY organization_id
         )
         DELETE FROM sync_events
         WHERE EXISTS (
           SELECT 1 FROM bound
           WHERE bound.organization_id = sync_events.organization_id
             AND sync_events.sync_id <= bound.upto
             AND sync_events.sync_id < bound.head
         )`,
        [cutoff],
      );
      yield* db.unsafe(
        `DELETE FROM sync_records
         WHERE deleted = 1
           AND sync_id < (
             SELECT MIN(event.sync_id) FROM sync_events AS event
             WHERE event.organization_id = sync_records.organization_id
           )`,
      );
    }),
  );
}
