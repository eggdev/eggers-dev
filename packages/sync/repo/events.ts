import * as Database from '@repo/sync/service/database';
import type { SqlDatabase } from '@repo/sync/service/database';
import type { Change, Delta } from '@repo/sync/types/protocol';
import { Clock, Effect } from 'effect';

const emptyChanges: ReadonlyArray<Change> = [];

type SyncEventRow = {
  readonly sync_id: unknown;
  readonly transaction_id: unknown;
  readonly changes: unknown;
};

/**
 * The sync ID of a transaction that the server applied, so a retry applies
 * once. One statement checks both `sync_events` and trimmed `sync_transactions`.
 */
export function findTransaction(
  db: SqlDatabase,
  organizationId: string,
  transactionId: string,
): Effect.Effect<number | undefined, unknown> {
  return db
    .unsafe<{ readonly sync_id: unknown }>(
      `SELECT sync_id FROM sync_events WHERE organization_id = ? AND transaction_id = ?
       UNION ALL
       SELECT sync_id FROM sync_transactions WHERE organization_id = ? AND transaction_id = ?
       LIMIT 1`,
      [organizationId, transactionId, organizationId, transactionId],
    )
    .pipe(Effect.map((rows) => (rows[0] ? Database.asNumber(rows[0].sync_id) : undefined)));
}

/** Returns whether `transactionId` has committed and its stored changes when still in `sync_events`. */
export function findTransactionChanges(
  db: SqlDatabase,
  organizationId: string,
  transactionId: string,
) {
  return Effect.gen(function* () {
    const events = yield* db.unsafe<{ readonly changes: unknown }>(
      `SELECT changes FROM sync_events WHERE organization_id = ? AND transaction_id = ? LIMIT 1`,
      [organizationId, transactionId],
    );
    const event = events[0];
    if (event) {
      return {
        committed: true as const,
        changes: Database.fromJson<ReadonlyArray<Change>>(event.changes, emptyChanges),
      };
    }
    const trimmed = yield* findTransaction(db, organizationId, transactionId);
    return trimmed === undefined
      ? { committed: false as const, changes: emptyChanges }
      : { committed: true as const, changes: emptyChanges };
  });
}

/** Returns the latest live record's stored data and committing transaction ID, surviving log trims. */
export function findRecordCommit(
  db: SqlDatabase,
  organizationId: string,
  model: string,
  recordId: string,
) {
  return Effect.gen(function* () {
    const records = yield* db.unsafe<{
      readonly sync_id: unknown;
      readonly data: unknown;
      readonly deleted: unknown;
    }>(
      `SELECT sync_id, data, deleted FROM sync_records
       WHERE organization_id = ? AND model = ? AND record_id = ? LIMIT 1`,
      [organizationId, model, recordId],
    );
    const record = records[0];
    if (!record || Database.fromIntBool(record.deleted)) {
      return;
    }
    const syncId = Database.asNumber(record.sync_id);
    const data =
      record.data === null || record.data === undefined
        ? null
        : Database.fromJson(record.data, null);
    const live = yield* db.unsafe<{ readonly transaction_id: unknown }>(
      `SELECT transaction_id FROM sync_events WHERE organization_id = ? AND sync_id = ? LIMIT 1`,
      [organizationId, syncId],
    );
    if (live[0]) {
      const txId = live[0].transaction_id;
      return { transactionId: typeof txId === 'string' ? txId : undefined, data };
    }
    const trimmed = yield* db.unsafe<{ readonly transaction_id: unknown }>(
      `SELECT transaction_id FROM sync_transactions WHERE organization_id = ? AND sync_id = ? LIMIT 1`,
      [organizationId, syncId],
    );
    const txId = trimmed[0]?.transaction_id;
    return { transactionId: typeof txId === 'string' ? txId : undefined, data };
  });
}

const recordKey = (change: { readonly model: string; readonly id: string }) =>
  `${change.model}\u0000${change.id}`;

function groupsBefore(db: SqlDatabase, organizationId: string, changes: ReadonlyArray<Change>) {
  const keys = [...new Map(changes.map((change) => [recordKey(change), change])).values()];
  if (keys.length === 0) {
    return Effect.succeed(new Map<string, ReadonlyArray<string>>());
  }
  const pairs = JSON.stringify(keys.map((change) => [change.model, change.id]));
  return db
    .unsafe<{
      readonly model: unknown;
      readonly record_id: unknown;
      readonly groups: unknown;
      readonly deleted: unknown;
    }>(
      `SELECT model, record_id, groups, deleted FROM sync_records
       WHERE organization_id = ?
         AND EXISTS (
           SELECT 1 FROM json_each(?) AS pair
           WHERE pair.value ->> 0 = sync_records.model
             AND pair.value ->> 1 = sync_records.record_id
         )`,
      [organizationId, pairs],
    )
    .pipe(
      Effect.map(
        (rows) =>
          new Map(
            rows.map((row) => [
              recordKey({
                model: Database.asString(row.model),
                id: Database.asString(row.record_id),
              }),
              Database.fromIntBool(row.deleted)
                ? []
                : Database.fromJson<ReadonlyArray<string>>(row.groups, []),
            ]),
          ),
      ),
    );
}

function withLeft(changes: ReadonlyArray<Change>, groups: Map<string, ReadonlyArray<string>>) {
  return changes.map((change): Change => {
    const key = recordKey(change);
    const left = (groups.get(key) ?? []).filter((group) => !change.groups.includes(group));
    groups.set(key, change.action === 'delete' ? [] : change.groups);
    const { left: _given, ...rest } = change;
    return left.length ? { ...rest, left } : rest;
  });
}

function saveRecords(
  db: SqlDatabase,
  organizationId: string,
  syncId: number,
  changes: ReadonlyArray<Change>,
) {
  const last = new Map(changes.map((change) => [recordKey(change), change]));
  const rows = [...last.values()];
  if (rows.length === 0) {
    return Effect.void;
  }
  return Database.inChunks(rows, Database.rowsPerInsert(7), (chunk) => {
    const placeholders = chunk.map(() => '(?, ?, ?, ?, ?, ?, ?)').join(', ');
    const params: unknown[] = [];
    for (const change of chunk) {
      params.push(
        organizationId,
        change.model,
        change.id,
        Database.toJson(change.groups),
        syncId,
        change.data === null ? null : Database.toJson(change.data),
        Database.toIntBool(change.action === 'delete'),
      );
    }
    return db.unsafe(
      `INSERT INTO sync_records (organization_id, model, record_id, groups, sync_id, data, deleted)
       VALUES ${placeholders}
       ON CONFLICT (organization_id, model, record_id) DO UPDATE SET
         groups = excluded.groups,
         sync_id = excluded.sync_id,
         data = excluded.data,
         deleted = excluded.deleted`,
      params,
    );
  });
}

/** Appends one event inside the caller's transaction. */
export function appendEvent(
  db: SqlDatabase,
  organizationId: string,
  transactionId: string | null,
  given: ReadonlyArray<Change>,
) {
  return Effect.gen(function* () {
    yield* db.unsafe(
      `INSERT INTO sync_counters (organization_id, next_sync_id) VALUES (?, 1)
       ON CONFLICT (organization_id) DO NOTHING`,
      [organizationId],
    );
    const counters = yield* db.unsafe<{ readonly next_sync_id: unknown }>(
      `SELECT next_sync_id FROM sync_counters WHERE organization_id = ? LIMIT 1`,
      [organizationId],
    );
    const syncId = counters[0] ? Database.asNumber(counters[0].next_sync_id, 1) : 1;
    yield* db.unsafe(`UPDATE sync_counters SET next_sync_id = ? WHERE organization_id = ?`, [
      syncId + 1,
      organizationId,
    ]);
    const changes = withLeft(given, yield* groupsBefore(db, organizationId, given));
    yield* saveRecords(db, organizationId, syncId, changes);
    const groups = [
      ...new Set(changes.flatMap((change) => [...change.groups, ...(change.left ?? [])])),
    ];
    const now = yield* Clock.currentTimeMillis;
    yield* db.unsafe(
      `INSERT INTO sync_events (organization_id, sync_id, transaction_id, changes, groups, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        organizationId,
        syncId,
        transactionId,
        Database.toJson(changes),
        Database.toJson(groups),
        now,
      ],
    );
    return { syncId, changes };
  });
}

/**
 * Sentinel `sync_id` for outbox-only idempotency receipts in `sync_transactions`.
 * Real event `sync_id` values start at `1`, so `-1` can never collide with
 * trimmed event provenance lookups in `findRecordCommit`.
 */
const outboxReceiptSyncId = -1;

/** Records an outbox-only transaction ID so retries do not enqueue duplicate work. */
export function recordEmptyTransaction(
  db: SqlDatabase,
  organizationId: string,
  transactionId: string,
) {
  return Clock.currentTimeMillis.pipe(
    Effect.flatMap((now) =>
      db.unsafe(
        `INSERT INTO sync_transactions (organization_id, transaction_id, sync_id, created_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT (organization_id, transaction_id) DO NOTHING`,
        [organizationId, transactionId, outboxReceiptSyncId, now],
      ),
    ),
  );
}

/** The newest sync ID of an organization, or 0 when its log is empty. */
export function headOf(db: SqlDatabase, organizationId: string): Effect.Effect<number, unknown> {
  return db
    .unsafe<{ readonly head: unknown }>(
      `SELECT MAX(sync_id) AS head FROM sync_events WHERE organization_id = ?`,
      [organizationId],
    )
    .pipe(
      Effect.map((rows) =>
        rows[0]?.head === null || rows[0]?.head === undefined ? 0 : Database.asNumber(rows[0].head),
      ),
    );
}

function deltasOf(rows: ReadonlyArray<SyncEventRow>): ReadonlyArray<Delta> {
  return rows.map((row) => ({
    syncId: Database.asNumber(row.sync_id),
    transactionId: typeof row.transaction_id === 'string' ? row.transaction_id : null,
    changes: Database.fromJson<ReadonlyArray<Change>>(row.changes, emptyChanges),
  }));
}

/** Up to `limit` events after `lastSyncId` that touch `groups`, oldest first. */
export function eventsAfter(
  db: SqlDatabase,
  organizationId: string,
  lastSyncId: number,
  groups: ReadonlySet<string>,
  limit: number,
) {
  return db
    .unsafe<SyncEventRow>(
      `SELECT sync_id, transaction_id, changes FROM sync_events
       WHERE organization_id = ?
         AND sync_id > ?
         AND EXISTS (
           SELECT 1 FROM json_each(sync_events.groups)
           WHERE value IN (SELECT value FROM json_each(?))
         )
       ORDER BY sync_id ASC
       LIMIT ?`,
      [organizationId, lastSyncId, Database.jsonListParam(groups), limit],
    )
    .pipe(
      Effect.map((rows) => ({
        deltas: deltasOf(rows),
        last: rows.length > 0 ? Database.asNumber(rows.at(-1)?.sync_id) : undefined,
        full: rows.length === limit,
      })),
    );
}

/** Up to `limit` events of an organization after `lastSyncId`, oldest first. */
export function eventsSince(
  db: SqlDatabase,
  organizationId: string,
  lastSyncId: number,
  limit: number,
) {
  return db
    .unsafe<SyncEventRow>(
      `SELECT sync_id, transaction_id, changes FROM sync_events
       WHERE organization_id = ? AND sync_id > ?
       ORDER BY sync_id ASC
       LIMIT ?`,
      [organizationId, lastSyncId, limit],
    )
    .pipe(
      Effect.map((rows) => ({
        deltas: deltasOf(rows),
        last: rows.length > 0 ? Database.asNumber(rows.at(-1)?.sync_id) : undefined,
        full: rows.length === limit,
      })),
    );
}

/** Backfills `sync_records` from `sync_events` when the table is empty. */
export function fillRecords(db: SqlDatabase) {
  return Effect.gen(function* () {
    const existing = yield* db.unsafe(`SELECT record_id FROM sync_records LIMIT 1`);
    if (existing.length > 0) {
      return;
    }
    const raw = yield* db.unsafe<SyncEventRow & { readonly organization_id: unknown }>(
      `SELECT organization_id, sync_id, transaction_id, changes
       FROM sync_events
       ORDER BY organization_id ASC, sync_id ASC`,
    );
    const latest = new Map<
      string,
      {
        organizationId: string;
        model: string;
        recordId: string;
        groups: ReadonlyArray<string>;
        syncId: number;
        data: Readonly<globalThis.Record<string, unknown>> | null;
        deleted: boolean;
      }
    >();
    for (const row of raw) {
      const orgId = Database.asString(row.organization_id);
      const syncId = Database.asNumber(row.sync_id);
      for (const change of Database.fromJson<ReadonlyArray<Change>>(row.changes, emptyChanges)) {
        latest.set(`${orgId}\u0000${change.model}\u0000${change.id}`, {
          organizationId: orgId,
          model: change.model,
          recordId: change.id,
          groups: change.groups,
          syncId,
          data: change.data,
          deleted: change.action === 'delete',
        });
      }
    }
    yield* Database.inChunks([...latest.values()], Database.rowsPerInsert(7), (chunk) => {
      const placeholders = chunk.map(() => '(?, ?, ?, ?, ?, ?, ?)').join(', ');
      const params: unknown[] = [];
      for (const row of chunk) {
        params.push(
          row.organizationId,
          row.model,
          row.recordId,
          Database.toJson(row.groups),
          row.syncId,
          row.data === null ? null : Database.toJson(row.data),
          Database.toIntBool(row.deleted),
        );
      }
      return db.unsafe(
        `INSERT INTO sync_records (organization_id, model, record_id, groups, sync_id, data, deleted)
         VALUES ${placeholders}
         ON CONFLICT (organization_id, model, record_id) DO NOTHING`,
        params,
      );
    });
  });
}
