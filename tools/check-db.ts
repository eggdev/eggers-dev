import { Database } from 'bun:sqlite';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import * as Migrations from '@repo/sync/service/migrations';
import ts from 'typescript';

/**
 * Checks every package with a `repo/migrations/` folder:
 *
 * - each entry (other than `.gitkeep`) is a numbered `<NNNN>_<name>.sql` file
 *   with a unique 4-digit prefix and non-empty SQL statements
 * - every migration applies cleanly to a fresh in-memory SQLite database
 *
 * See docs/contributing/setup/migrations.md.
 */
const sqlFileName = /^(\d{4})_([a-z0-9][a-z0-9_-]*)\.sql$/u;

/** Each `packages/*` folder with a `repo/migrations/` directory. */
export function databasePackages(root: string): string[] {
  const packages = path.join(root, 'packages');
  if (!existsSync(packages)) {
    return [];
  }
  return readdirSync(packages, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `packages/${entry.name}`)
    .filter((folder) => existsSync(path.join(root, folder, 'repo', 'migrations')))
    .toSorted();
}

/** Layout and numbering problems in one package's `repo/migrations/` folder. */
export function layoutProblems(root: string, folder: string): string[] {
  const migrations = path.join(root, folder, 'repo', 'migrations');
  if (!existsSync(migrations)) {
    return [`${folder}/repo/migrations/ is missing. Restore it with a \`.gitkeep\`.`];
  }
  const problems: string[] = [];
  const seenNumbers = new Map<number, string>();
  for (const entry of readdirSync(migrations, { withFileTypes: true }).toSorted((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    const where = `${folder}/repo/migrations/${entry.name}`;
    if (entry.name === '.gitkeep') {
      continue;
    }
    if (!entry.isFile() || !sqlFileName.test(entry.name)) {
      problems.push(
        `${where}: expected a numbered SQL migration file like \`0001_init.sql\`. Rename or remove this entry.`,
      );
      continue;
    }
    const match = sqlFileName.exec(entry.name);
    const id = Number(match?.[1] ?? '0');
    const previous = seenNumbers.get(id);
    if (previous) {
      problems.push(
        `${where}: shares migration number ${match?.[1]} with \`${previous}\`. Give each migration a unique 4-digit prefix.`,
      );
    } else {
      seenNumbers.set(id, entry.name);
    }
  }
  return problems;
}

/** Verifies every migration in one package applies cleanly on a fresh SQLite database. */
export function applyProblems(root: string, folder: string): string[] {
  const migrationsDir = path.join(root, folder, 'repo', 'migrations');
  const files = readdirSync(migrationsDir)
    .filter((name) => sqlFileName.test(name))
    .toSorted((a, b) => a.localeCompare(b));
  if (files.length === 0) {
    return [];
  }
  const db = new Database(':memory:');
  try {
    for (const file of files) {
      const fullPath = path.join(migrationsDir, file);
      const statements = Migrations.splitSqlStatements(readFileSync(fullPath, 'utf-8'));
      if (statements.length === 0) {
        return [`${folder}/repo/migrations/${file}: contains no SQL statements.`];
      }
      try {
        db.exec('BEGIN IMMEDIATE');
        for (const statement of statements) {
          db.exec(statement);
        }
        db.exec('COMMIT');
      } catch (error) {
        try {
          db.exec('ROLLBACK');
        } catch {
          // Ignore rollback failure when transaction is already inactive.
        }
        const message = error instanceof Error ? error.message : String(error);
        return [`${folder}/repo/migrations/${file}: SQLite rejected this migration (${message}).`];
      }
    }
    return [];
  } finally {
    db.close();
  }
}

const aggregate = /\b(?:count|sum|avg|min|max)\s*\(/iu;
const sqlTokens =
  /--[^\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|"(?:""|[^"])*"|`[^`]*`|\[[^\]]*\]|[a-z_]\w*|\d+(?:\.\d+)?|[^\s]/giu;

function isAggregate(fn: string, args: string[], next: string | undefined) {
  if (next === 'over') {
    return false;
  }
  if (fn === 'min' || fn === 'max') {
    return !args.includes(',');
  }
  return ['sum', 'count', 'avg'].includes(fn);
}

function bareColumn(expression: string) {
  const value = expression.replace(/\bas\s+\S+\s*$/u, '').trim();
  if (value.includes('@') || value.includes(' over ')) {
    return false;
  }
  if (value === '*' || value.endsWith('. *')) {
    return true;
  }
  return /[a-z_"[`]/u.test(
    value.replaceAll(/'(?:''|[^'])*'|\b(?:null|true|false|distinct)\b|\b\w+ (?=\()/gu, ''),
  );
}

/** Reduce nested expressions first so GROUP BY cannot leak across subqueries or UNION arms. */
function mixedProjections(sql: string) {
  const tokens = Array.from(sql.matchAll(sqlTokens), (m) => m[0])
    .filter((t) => !t.startsWith('--') && !t.startsWith('/*'))
    .map((t) => {
      if (t.startsWith("'")) {
        return '?';
      }
      if (/^["[`]/u.test(t)) {
        return 'quoted_column';
      }
      return t.toLowerCase();
    });
  let cursor = 0;
  let problems = 0;
  function group(): string[] {
    const flat: string[] = [];
    while (cursor < tokens.length) {
      const token = tokens[cursor++];
      if (!token || token === ')') {
        break;
      }
      if (token !== '(') {
        flat.push(token);
        continue;
      }
      const inner = group();
      const fn = flat.at(-1) ?? '';
      if (inner.includes('select')) {
        flat.push('?');
        continue;
      }
      if (isAggregate(fn, inner, tokens[cursor])) {
        flat.pop();
        flat.push('@');
      } else {
        flat.push('(', ...inner.filter((part) => part !== ','), ')');
      }
    }
    for (const [i, token] of flat.entries()) {
      if (token !== 'select') {
        continue;
      }
      const arm =
        flat
          .slice(i + 1)
          .join(' ')
          .split(/\b(?:union|except|intersect)\b|;/u)[0] ?? '';
      const projection = arm.split(/\bfrom\b/u)[0] ?? '';
      if (
        !/\bgroup by\b/u.test(arm) &&
        projection.includes('@') &&
        projection.split(',').some(bareColumn)
      ) {
        problems++;
      }
    }
    return flat;
  }
  group();
  return problems;
}

function queryProblems(file: string, source: string) {
  if (!aggregate.test(source) || !/\bselect\b/iu.test(source)) {
    return [];
  }
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest);
  const problems: string[] = [];
  function visit(node: ts.Node) {
    if (ts.isStringLiteralLike(node) || ts.isTemplateExpression(node)) {
      const sql = ts.isTemplateExpression(node)
        ? node.head.text + node.templateSpans.map((span) => '?' + span.literal.text).join('')
        : node.text;
      if (aggregate.test(sql) && /\bselect\b/iu.test(sql)) {
        const line = tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1;
        for (let i = mixedProjections(sql); i > 0; i--) {
          problems.push(`${file}:${line}: SELECT mixes columns and aggregates without GROUP BY.`);
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return problems;
}

export function checkDb(root: string): string[] {
  const problems = databasePackages(root).flatMap((folder) => {
    const layout = layoutProblems(root, folder);
    return layout.length ? layout : applyProblems(root, folder);
  });
  for (const file of new Bun.Glob('{apps,features,packages,tools}/**/*.ts').scanSync({
    cwd: root,
  })) {
    if (/(?:^|\/)(?:node_modules|out-tsc|dist)\/|\.d\.ts$/u.test(file)) {
      continue;
    }
    problems.push(...queryProblems(file, readFileSync(path.join(root, file), 'utf-8')));
  }
  return problems;
}

if (import.meta.main) {
  const problems = checkDb(process.cwd());
  if (problems.length) {
    console.error(
      [
        `Database check failed (${problems.length}).`,
        'See docs/contributing/setup/migrations.md.',
        '',
        ...problems,
      ].join('\n'),
    );
    process.exitCode = 1;
  } else {
    console.log('Each SQL migration is numbered cleanly and applies on SQLite.');
  }
}
