import * as Fields from '@repo/sync/contract/fields';
import * as Database from '@repo/sync/service/database';
import type { SqlDatabase } from '@repo/sync/service/database';
import type { Delta } from '@repo/sync/types/protocol';
import { Effect } from 'effect';

/** The key of the last record of a page. The next page starts after it. */
export type RecordCursor = { readonly model: string; readonly recordId: string };

type SyncRecordRow = {
  readonly model: unknown;
  readonly record_id: unknown;
  readonly groups: unknown;
  readonly sync_id: unknown;
  readonly data: unknown;
};

/** Up to `limit` live records of a group, after `after`, in key order. */
export function liveRecords(
  db: SqlDatabase,
  organizationId: string,
  group: string,
  skip: ReadonlySet<string>,
  after: RecordCursor | undefined,
  limit: number,
  models?: ReadonlyArray<string>,
) {
  if (models !== undefined && models.length === 0) {
    const emptyDeltas: Delta[] = [];
    return Effect.succeed({ deltas: emptyDeltas, last: undefined, full: false });
  }
  const clauses = [
    'organization_id = ?',
    'deleted = 0',
    'EXISTS (SELECT 1 FROM json_each(sync_records.groups) WHERE value = ?)',
  ];
  const params: unknown[] = [organizationId, group];
  if (models !== undefined) {
    clauses.push('model IN (SELECT value FROM json_each(?))');
    params.push(Database.jsonListParam(models));
  }
  if (skip.size > 0) {
    clauses.push(
      'NOT EXISTS (SELECT 1 FROM json_each(sync_records.groups) WHERE value IN (SELECT value FROM json_each(?)))',
    );
    params.push(Database.jsonListParam(skip));
  }
  if (after) {
    clauses.push('(model, record_id) > (?, ?)');
    params.push(after.model, after.recordId);
  }
  params.push(limit);

  return db
    .unsafe<SyncRecordRow>(
      `SELECT model, record_id, groups, sync_id, data FROM sync_records
       WHERE ${clauses.join(' AND ')}
       ORDER BY model ASC, record_id ASC
       LIMIT ?`,
      params,
    )
    .pipe(
      Effect.map((rows) => {
        const last = rows.at(-1);
        return {
          deltas: rows.map((row): Delta => ({
            syncId: Database.asNumber(row.sync_id),
            transactionId: null,
            changes: [
              {
                model: Database.asString(row.model),
                id: Database.asString(row.record_id),
                action: 'upsert',
                data:
                  row.data === null || row.data === undefined
                    ? null
                    : Database.fromJson(row.data, 'object'),
                groups: Database.fromJson(row.groups, Fields.list('string')),
              },
            ],
          })),
          last: last
            ? { model: Database.asString(last.model), recordId: Database.asString(last.record_id) }
            : undefined,
          full: rows.length === limit,
        };
      }),
    );
}
