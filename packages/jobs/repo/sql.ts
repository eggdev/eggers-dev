import * as SyncDb from '@repo/sync/service/database';
import { Effect } from 'effect';

type Params = ReadonlyArray<unknown>;

/** A stored text as one of the values of its field, or the first value when it is none of them. */
export function oneOf<const Values extends readonly [string, ...string[]]>(
  values: Values,
  value: string,
): Values[number] {
  return values.find((item) => item === value) ?? values[0];
}

/** Execute a parameterized SQLite statement and decode the selected rows. */
export function rows<Raw extends object, Row>(
  db: SyncDb.SqlDatabase,
  decode: (raw: Raw) => Row,
  sql: string,
  params: Params = [],
) {
  return db.unsafe<Raw>(sql, params).pipe(Effect.map((result) => result.map(decode)));
}

/** Column and table identifiers in these statements come from the repository. */
export function upsert<Raw extends object, Row>(
  db: SyncDb.SqlDatabase,
  table: string,
  decode: (raw: Raw) => Row,
  record: globalThis.Record<string, string | number | null>,
  stableColumns: ReadonlyArray<string> = [],
  condition = '',
) {
  const columns = Object.keys(record);
  const updates = columns
    .filter((column) => !['organization_id', 'id', ...stableColumns].includes(column))
    .map((column) => `${column} = excluded.${column}`);
  return rows(
    db,
    decode,
    `INSERT INTO ${table} (${columns.join(', ')})
     VALUES (${columns.map(() => '?').join(', ')})
     ON CONFLICT (organization_id, id) DO UPDATE SET ${updates.join(', ')}
     ${condition} RETURNING *`,
    Object.values(record),
  );
}

export function insertBatch(
  db: SyncDb.SqlDatabase,
  table: string,
  records: ReadonlyArray<globalThis.Record<string, string | number | null>>,
  conflict = '',
) {
  const first = records[0];
  if (!first) {
    return Effect.void;
  }
  const columns = Object.keys(first);
  const placeholders = `(${columns.map(() => '?').join(', ')})`;
  return SyncDb.inChunks(records, SyncDb.rowsPerInsert(columns.length), (chunk) =>
    db.unsafe(
      `INSERT INTO ${table} (${columns.join(', ')}) VALUES ${chunk.map(() => placeholders).join(', ')} ${conflict}`,
      chunk.flatMap((record) => columns.map((column) => record[column])),
    ),
  );
}
