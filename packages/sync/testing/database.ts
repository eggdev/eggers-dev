import { SqliteClient } from '@effect/sql-sqlite-bun';
import { migrateSync } from '@repo/sync/runtime/migrate.server';
import { WakeLocal } from '@repo/sync/runtime/wake.server';
import * as Database2 from '@repo/sync/service/database';
import type { SqlDatabase } from '@repo/sync/service/database';
import { Effect, Layer } from 'effect';

type Migration = (db: SqlDatabase) => Effect.Effect<unknown, unknown>;

const maxValueBytes = 2 * 1024 * 1024;
const maxRowBytes = 2 * 1024 * 1024;
const encoder = new TextEncoder();

function exactSizeOf(value: unknown): number {
  if (typeof value === 'string') {
    return encoder.encode(value).length;
  }
  return value instanceof Uint8Array ? value.byteLength : 0;
}

function approxSizeOf(value: unknown): number {
  if (typeof value === 'string') {
    return value.length * 3 <= maxValueBytes ? 0 : encoder.encode(value).length;
  }
  return value instanceof Uint8Array ? value.byteLength : 0;
}

function overLimit(query: string, params: ReadonlyArray<unknown>): string | null {
  if (params.length > Database2.maxParameters) {
    return `too many SQL variables: the statement binds ${params.length} parameters, and a Durable Object binds at most ${Database2.maxParameters}. Insert in chunks, or pass a list as one JSON parameter. ${query.slice(0, 200)}`;
  }
  const big = params.findIndex((value) => approxSizeOf(value) > maxValueBytes);
  if (big !== -1) {
    return `string or blob too big: parameter ${big + 1} holds ${exactSizeOf(params[big])} bytes, and a Durable Object holds at most ${maxValueBytes}. ${query.slice(0, 200)}`;
  }
  let bound = 0;
  for (const value of params) {
    bound += typeof value === 'string' ? value.length * 3 : exactSizeOf(value);
  }
  if (bound > maxRowBytes) {
    const columns = /^insert into\s+\S+\s*\(([^)]*)\)\s*values/iu.exec(query.trim());
    const width = columns?.[1] ? columns[1].split(',').length : params.length;
    let maxRow = 0;
    for (let start = 0; start < params.length; start += Math.max(width, 1)) {
      const size = params
        .slice(start, start + width)
        .reduce<number>((sum, value) => sum + exactSizeOf(value), 0);
      if (size > maxRow) {
        maxRow = size;
      }
    }
    if (maxRow > maxRowBytes) {
      return `row too big: one row holds ${maxRow} bytes, and a Durable Object row holds at most ${maxRowBytes}. ${query.slice(0, 200)}`;
    }
  }
  return null;
}

/**
 * Wraps a `SqlClient` so `unsafe` enforces Durable Object SQLite's hard limits
 * (100 bound parameters, 2 MB value and row caps) during Bun tests.
 */
export function guardSqlLimits(client: SqlDatabase): SqlDatabase {
  const originalUnsafe = client.unsafe.bind(client);
  const guardedUnsafe = ((sql: string, params?: ReadonlyArray<unknown>) => {
    const refused = overLimit(sql, params ?? []);
    if (refused !== null) {
      return Effect.die(new Error(refused));
    }
    return originalUnsafe(sql, params);
  }) as SqlDatabase['unsafe'];
  return new Proxy(client, {
    get(target, prop, receiver) {
      if (prop === 'unsafe') {
        return guardedUnsafe;
      }
      const value = Reflect.get(target, prop, receiver);
      return typeof value === 'function' ? value.bind(target) : value;
    },
    apply(target, thisArg, argArray) {
      return Reflect.apply(target, thisArg, argArray);
    },
  });
}

/**
 * A fresh in-memory SQLite database for one test, with the event log and each
 * supplied package migration applied. Enforces Durable Object SQLite limits.
 */
export function DatabaseTest(...migrations: ReadonlyArray<Migration>) {
  const database = Layer.effect(Database2.Database)(
    Effect.gen(function* () {
      const raw = yield* SqliteClient.SqliteClient;
      const db = guardSqlLimits(raw);
      yield* migrateSync(db).pipe(Effect.orDie);
      for (const run of migrations) {
        yield* run(db).pipe(Effect.orDie);
      }
      return db;
    }),
  );
  return Layer.mergeAll(database, WakeLocal).pipe(
    Layer.provideMerge(SqliteClient.layer({ filename: ':memory:' })),
  );
}
