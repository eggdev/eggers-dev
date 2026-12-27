import * as Fields from '@repo/sync/contract/fields';
import type { RecordField, ValueOf } from '@repo/sync/contract/fields';
import { Context, Effect, Option } from 'effect';
import type { SqlClient } from 'effect/sql';

/**
 * The authority database backed directly by Effect's `SqlClient`.
 * Durable Object SQLite (production) and `bun:sqlite` (tests and local dev)
 * share this interface, and `withTransaction` runs natively in both drivers.
 */
export type SqlDatabase = SqlClient.SqlClient;

/** The authority database. The composition root selects the SQLite driver. */
export class Database extends Context.Service<Database, SqlDatabase>()('sync/Database') {}

/**
 * The most parameters that one statement binds in a Durable Object. 101 fails
 * there with "too many SQL variables", and `bun:sqlite` does not enforce it,
 * so the test database wrapper enforces it locally.
 * @internal
 */
export const maxParameters = 100;

/** Conservative parameter budget for chunked queries and multi-row inserts. */
const safeChunkParams = 80;

/** How many rows with `columnCount` bound columns fit in one statement. */
export function rowsPerInsert(columnCount: number, extra = 0): number {
  return Math.max(1, Math.floor((safeChunkParams - extra) / Math.max(1, columnCount)));
}

/** Runs `write` on `rows` in chunks of `size`, in order, within DO parameter limits. */
export function inChunks<T, E, R>(
  rows: ReadonlyArray<T>,
  size: number,
  write: (chunk: ReadonlyArray<T>) => Effect.Effect<unknown, E, R>,
) {
  const step = Math.max(1, size);
  const chunks = globalThis.Array.from({ length: Math.ceil(rows.length / step) }, (_, index) =>
    rows.slice(index * step, (index + 1) * step),
  );
  return Effect.forEach(chunks, write, { discard: true });
}

/** Encodes a list of strings as a single JSON array parameter for `json_each(?)`. */
export function jsonListParam(values: Iterable<string>): string {
  return JSON.stringify([...values]);
}

/** Converts a SQLite boolean column (`0` / `1` / boolean) to a boolean. */
export function fromIntBool(value: unknown): boolean {
  return value === true || value === 1 || value === '1';
}

/** Converts a boolean to a SQLite integer (`0` or `1`). */
export function toIntBool(value: boolean): number {
  return value ? 1 : 0;
}

/** Converts a SQLite integer Unix ms timestamp to a `Date`. */
export function fromMs(value: unknown): Date {
  if (value instanceof Date) {
    return value;
  }
  return new Date(Number(value));
}

/** Converts a nullable SQLite integer Unix ms timestamp to `Date | null`. */
export function fromNullableMs(value: unknown): Date | null {
  if (value === null || value === undefined) {
    return null;
  }
  return fromMs(value);
}

/** Converts a `Date` (or ms number) to a SQLite integer Unix ms timestamp. */
export function toMs(value: Date | number): number {
  return value instanceof Date ? value.getTime() : value;
}

/** Converts a nullable `Date` (or ms number) to `number | null`. */
export function toNullableMs(value: Date | number | null | undefined): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  return toMs(value);
}

/** Preserve SQL NULL defaults. Malformed JSON and wrong field shapes must surface as corruption. */
export function fromJson<const K extends RecordField>(value: unknown, kind: K): ValueOf<K> {
  const parsed: unknown = typeof value === 'string' ? JSON.parse(value) : value;
  const data =
    (value === null || value === undefined) && typeof kind === 'object' && kind.kind === 'list'
      ? []
      : parsed;
  return Option.getOrThrowWith(
    Fields.kindMatches(kind, data) ? Option.some(data) : Option.none(),
    () => new Error('Stored JSON does not match its field contract.'),
  );
}

/** Encodes a value as JSON text for a SQLite `text` column. */
export function toJson(value: unknown): string {
  return JSON.stringify(value);
}

/** Normalizes a nullable SQLite column value to `string | null`. */
export function asNullableString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/** Normalizes a SQLite column value to a string (empty when null/undefined). */
export function asString(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  return value === null || value === undefined ? '' : String(value);
}

/** Normalizes a SQLite integer/numeric column value to a finite number. */
export function asNumber(value: unknown, fallback = 0): number {
  const num = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(num) ? num : fallback;
}
