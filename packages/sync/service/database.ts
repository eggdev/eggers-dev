import { getTableColumns, sql } from 'drizzle-orm';
import type { SQLWrapper } from 'drizzle-orm';
import type {
  EffectSQLiteDoQueryEffectHKT,
  EffectSQLiteDoRunResult,
} from 'drizzle-orm/effect-sqlite-do/session';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';
import type { SQLiteEffectDatabase } from 'drizzle-orm/sqlite-core/effect';
import { Context, Effect } from 'effect';

/**
 * The authority database, as Drizzle sees it: SQLite. The Durable Object
 * driver (production) and the `bun:sqlite` driver (tests, and the Bun API
 * until the Worker runs it) both give this type, so each repo is written
 * once. A transaction has the same type.
 */
export type DrizzleDatabase = SQLiteEffectDatabase<
  EffectSQLiteDoQueryEffectHKT,
  EffectSQLiteDoRunResult
>;

/** The authority database. The composition root of the server app selects the driver. */
export class Database extends Context.Service<Database, DrizzleDatabase>()('sync/Database') {}

/**
 * The most parameters that one statement binds in a Durable Object. 101
 * fails there with "too many SQL variables", and `bun:sqlite` does not
 * enforce it, so the test driver checks it.
 */
const maxParameters = 100;

/**
 * How many rows of `table` one insert takes: each row binds one parameter
 * for each column, and `extra` parameters of the statement stay free.
 */
export function rowsPerInsert(table: SQLiteTable, extra = 0) {
  return Math.max(
    1,
    Math.floor((maxParameters - extra) / Object.keys(getTableColumns(table)).length),
  );
}

/**
 * Runs `write` on `rows` in chunks of `size`, in order, so no statement binds
 * more than 100 parameters. Run it in a transaction when the rows must land
 * together.
 */
export function inChunks<T, E, R>(
  rows: ReadonlyArray<T>,
  size: number,
  write: (chunk: ReadonlyArray<T>) => Effect.Effect<unknown, E, R>,
) {
  const chunks = Array.from({ length: Math.ceil(rows.length / size) }, (_, index) =>
    rows.slice(index * size, (index + 1) * size),
  );
  return Effect.forEach(chunks, write, { discard: true });
}

/**
 * `column in (values)` with the list as one JSON parameter, read with
 * `json_each`, so a list of any length binds one parameter.
 */
export function inJson(column: SQLWrapper, values: Iterable<string>) {
  return sql`${column} in (select value from json_each(${JSON.stringify([...values])}))`;
}

/**
 * Whether the JSON array in `column` holds one of `values`. The values go in
 * as one JSON parameter, so a list of any length binds one parameter.
 */
export function overlapsJson(column: SQLWrapper, values: Iterable<string>) {
  return sql`exists (select 1 from json_each(${column}) where value in (select value from json_each(${JSON.stringify([...values])})))`;
}
