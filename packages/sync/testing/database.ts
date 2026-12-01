import { SqliteClient } from '@effect/sql-sqlite-bun';
import { migrateSync } from '@repo/sync/runtime/migrate.server';
import { WakeLocal } from '@repo/sync/runtime/wake.server';
import { Database } from '@repo/sync/service/database';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import * as BunDrizzle from 'drizzle-orm/effect-sqlite-bun';
import { Effect, Layer } from 'effect';

type Migration = (db: DrizzleDatabase) => Effect.Effect<unknown, unknown>;

/** The most parameters that one statement binds in a Durable Object. 101 fails there. */
const maxParameters = 100;

/** The largest string or blob that one value of a Durable Object row holds, in bytes. */
const maxValueBytes = 2 * 1024 * 1024;

const bytes = new TextEncoder();

/** The size of one bound value in bytes, or 0 for a value that is neither text nor a blob. */
function sizeOf(value: unknown) {
  if (typeof value === 'string') {
    // A UTF-16 unit takes at most 3 bytes in UTF-8, so a short string needs no count.
    return value.length * 3 <= maxValueBytes ? 0 : bytes.encode(value).length;
  }
  return value instanceof Uint8Array ? value.byteLength : 0;
}

/** The largest row of a Durable Object, all its values together, in bytes. */
const maxRowBytes = 2 * 1024 * 1024;

/** The size of one bound value in bytes, counted exactly. */
function exactSizeOf(value: unknown) {
  if (typeof value === 'string') {
    return bytes.encode(value).length;
  }
  return value instanceof Uint8Array ? value.byteLength : 0;
}

/**
 * The bytes of each row that the statement writes. An insert binds its rows
 * one after the other, as wide as its column list. Any other statement
 * writes one row at most, so all of its values count as one.
 */
function rowSizes(query: string, params: ReadonlyArray<unknown>) {
  const columns = /^insert into\s+\S+\s*\(([^)]*)\)\s*values/iu.exec(query.trim());
  const width = columns?.[1] ? columns[1].split(',').length : params.length;
  const sizes: Array<number> = [];
  for (let start = 0; start < params.length; start += Math.max(width, 1)) {
    sizes.push(
      params
        .slice(start, start + width)
        .reduce<number>((sum, value) => sum + exactSizeOf(value), 0),
    );
  }
  return sizes;
}

/** Whether the values together may pass the row limit: a UTF-16 unit takes at most 3 bytes. */
function mayPassRow(params: ReadonlyArray<unknown>) {
  let bound = 0;
  for (const value of params) {
    bound += typeof value === 'string' ? value.length * 3 : exactSizeOf(value);
  }
  return bound > maxRowBytes;
}

/**
 * Why a Durable Object would refuse this statement, or `null` when it would
 * run it. `bun:sqlite` binds 32,766 parameters and takes a row of a
 * gigabyte, so without this check a unit test passes where production fails.
 */
function overLimit(query: string, params: ReadonlyArray<unknown>) {
  if (params.length > maxParameters) {
    return `too many SQL variables: the statement binds ${params.length} parameters, and a Durable Object binds at most ${maxParameters}. Insert in chunks, or give a list as one JSON parameter. ${query.slice(0, 200)}`;
  }
  const big = params.findIndex((value) => sizeOf(value) > maxValueBytes);
  if (big !== -1) {
    return `string or blob too big: parameter ${big + 1} holds ${sizeOf(params[big])} bytes, and a Durable Object row holds at most ${maxValueBytes}. ${query.slice(0, 200)}`;
  }
  const row = mayPassRow(params) ? Math.max(...rowSizes(query, params)) : 0;
  if (row > maxRowBytes) {
    return `row too big: one row holds ${row} bytes, and a Durable Object row holds at most ${maxRowBytes}. Write the data in smaller rows. ${query.slice(0, 200)}`;
  }
  return null;
}

/**
 * Drizzle's query logger, as a guard: each statement that a Durable Object
 * would refuse dies here, before `bun:sqlite` runs it.
 */
export const limitGuard = BunDrizzle.EffectLogger.of({
  logQuery: (query, params) => {
    const refused = overLimit(query, params);
    return refused === null ? Effect.void : Effect.die(new Error(refused));
  },
});

/**
 * `Database` over the SQLite client of the context, with the limit guard. A
 * test that wraps the logger builds on `limitGuard` itself.
 */
export const guardedDatabase = (logger = limitGuard) =>
  Effect.map(
    BunDrizzle.make().pipe(
      Effect.provideService(BunDrizzle.EffectLogger, logger),
      Effect.provide(BunDrizzle.DefaultServices),
    ),
    // The `bun:sqlite` driver types its session apart from the Durable Object driver.
    (db): DrizzleDatabase => db,
  );

/**
 * A fresh SQLite database in memory for one test, with the event log and
 * each package migration from `migrations` applied. It is the engine of the
 * Durable Object, not a fake, and it refuses each statement that the object
 * would refuse: more than 100 parameters, or a value or a row over 2 MB. It gives the
 * SQLite client too, so a test can build a second `Database` over it, and the
 * one-process `Wake`.
 */
export function DatabaseTest(...migrations: ReadonlyArray<Migration>) {
  const database = Layer.effect(Database)(
    Effect.tap(guardedDatabase(), (db) =>
      Effect.gen(function* () {
        yield* migrateSync(db);
        for (const run of migrations) {
          yield* run(db);
        }
      }).pipe(Effect.orDie),
    ),
  );
  return Layer.mergeAll(database, WakeLocal).pipe(
    Layer.provideMerge(SqliteClient.layer({ filename: ':memory:' })),
  );
}
