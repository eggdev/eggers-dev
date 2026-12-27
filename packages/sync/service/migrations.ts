import type { SqlDatabase } from '@repo/sync/service/database';
import { Clock, Effect } from 'effect';

/**
 * One bundled SQL migration. `legacyName` matches the Drizzle folder name
 * stored in existing `__migrations_<pkg>` tables so existing Durable Object
 * databases upgrade in place without re-running applied migrations.
 */
export type BundledMigration = {
  readonly name: string;
  readonly legacyName?: string;
  readonly sql: string;
};

const statementBreakpoint = /-->\s*statement-breakpoint/giu;

/**
 * Splits a SQLite migration script into individual executable statements while
 * keeping string literals, line comments, block comments, and `BEGIN ... END`
 * trigger bodies intact.
 */
function consumeQuoted(section: string, start: number, quote: string, doubled: boolean) {
  let i = start + 1;
  while (i < section.length) {
    const ch = section[i] ?? '';
    if (doubled && ch === quote && section[i + 1] === quote) {
      i += 2;
      continue;
    }
    if (ch === quote) {
      return i + 1;
    }
    i += 1;
  }
  return section.length;
}

function consumeWord(section: string, start: number) {
  let j = start + 1;
  while (j < section.length && /[A-Za-z0-9_]/u.test(section[j] ?? '')) {
    j += 1;
  }
  return j;
}

function consumeComment(section: string, start: number, next: string) {
  if (section[start] === '-' && next === '-') {
    const nl = section.indexOf('\n', start + 2);
    return { end: nl === -1 ? section.length : nl + 1, text: nl === -1 ? '' : '\n' };
  }
  if (section[start] === '/' && next === '*') {
    const close = section.indexOf('*/', start + 2);
    return { end: close === -1 ? section.length : close + 2, text: '' };
  }
  return null;
}

const closingQuotes: Readonly<
  globalThis.Record<string, { readonly end: string; readonly doubled: boolean }>
> = {
  "'": { end: "'", doubled: true },
  '"': { end: '"', doubled: true },
  '`': { end: '`', doubled: false },
  '[': { end: ']', doubled: false },
};

function splitSectionStatements(section: string): string[] {
  const out: string[] = [];
  let current = '';
  let i = 0;
  let triggerDepth = 0;
  let afterCreateTrigger = false;
  const flush = () => {
    const trimmed = current.trim();
    if (trimmed.length > 0) {
      out.push(trimmed);
    }
    current = '';
    triggerDepth = 0;
    afterCreateTrigger = false;
  };
  while (i < section.length) {
    const ch = section[i] ?? '';
    const comment = consumeComment(section, i, section[i + 1] ?? '');
    if (comment) {
      current += comment.text;
      i = comment.end;
      continue;
    }
    const quote = closingQuotes[ch];
    if (quote) {
      const end = consumeQuoted(section, i, quote.end, quote.doubled);
      current += section.slice(i, end);
      i = end;
      continue;
    }
    if (/[A-Za-z_]/u.test(ch)) {
      const end = consumeWord(section, i);
      const word = section.slice(i, end);
      const upper = word.toUpperCase();
      if (upper === 'TRIGGER' && /^\s*CREATE\s+(?:TEMP\s+|TEMPORARY\s+)?$/iu.test(current)) {
        afterCreateTrigger = true;
      } else if (
        (upper === 'BEGIN' && afterCreateTrigger) ||
        (upper === 'CASE' && triggerDepth > 0)
      ) {
        triggerDepth += 1;
      } else if (upper === 'END' && triggerDepth > 0) {
        triggerDepth -= 1;
      }
      current += word;
      i = end;
      continue;
    }
    if (ch === ';' && triggerDepth === 0) {
      flush();
    } else {
      current += ch;
    }
    i += 1;
  }
  flush();
  return out;
}

export function splitSqlStatements(source: string): string[] {
  return source.split(statementBreakpoint).flatMap(splitSectionStatements);
}

/** Deterministic non-cryptographic hex digest matching Drizzle's journal text field shape. */
function hashSql(sql: string): string {
  let h1 = 0x81_1c_9d_c5;
  let h2 = 0x01_00_01_93;
  for (let i = 0; i < sql.length; i++) {
    const code = sql.codePointAt(i) ?? 0;
    h1 ^= code;
    h1 = Math.imul(h1, 0x01_00_01_93) >>> 0;
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x85_eb_ca_6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

/**
 * Runs the bundled SQL migrations of one package using pure `effect/sql` with
 * zero filesystem access (works identically on Cloudflare Workers and Bun).
 * Reads and updates the existing Drizzle-compatible `__migrations_<pkg>` table
 * and skips any migration whose `name` or `legacyName` is already recorded.
 */
export function migratePackage(
  db: SqlDatabase,
  pkg: string,
  migrations: ReadonlyArray<BundledMigration>,
): Effect.Effect<void, unknown> {
  if (!/^[a-z][a-z0-9_]*$/u.test(pkg)) {
    return Effect.die(new Error(`Invalid migration package name: ${pkg}`));
  }
  const table = `__migrations_${pkg}`;
  return Effect.gen(function* () {
    yield* db.unsafe(
      `CREATE TABLE IF NOT EXISTS "${table}" (id INTEGER PRIMARY KEY AUTOINCREMENT, hash TEXT NOT NULL, created_at NUMERIC, name TEXT, applied_at TEXT)`,
    );
    const appliedRows = yield* db.unsafe<{ readonly name: string | null }>(
      `SELECT name FROM "${table}"`,
    );
    const existing = new Set(
      appliedRows.flatMap((row) => (typeof row.name === 'string' ? [row.name] : [])),
    );
    const ordered = [...migrations].toSorted((a, b) => a.name.localeCompare(b.name));
    for (const migration of ordered) {
      if (
        existing.has(migration.name) ||
        (migration.legacyName !== undefined && existing.has(migration.legacyName))
      ) {
        continue;
      }
      const statements = splitSqlStatements(migration.sql);
      yield* db.withTransaction(
        Effect.gen(function* () {
          for (const statement of statements) {
            yield* db.unsafe(statement);
          }
          const now = yield* Clock.currentTimeMillis;
          yield* db.unsafe(
            `INSERT INTO "${table}" (hash, created_at, name, applied_at) VALUES (?, ?, ?, ?)`,
            [hashSql(migration.sql), now, migration.name, new Date(now).toISOString()],
          );
        }),
      );
      existing.add(migration.name);
    }
  });
}
