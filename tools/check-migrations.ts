import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { findBase } from '@tools/check-base';

/**
 * A migration that reached `main` never changes. Migration `.sql` files live
 * in a folder named `migrations` under apps/, features/ or packages/. This check compares
 * the working tree with a base commit on `main` and rejects a change, rename or
 * deletion of a migration that the base already has. A new migration passes.
 * Other files in the folder, such as the migration tool's journal, can change.
 *
 * One exception: a reset that the owner approved, such as a move to another
 * database, may delete merged migrations. `tools/migration-resets.json` lists
 * each path that it deletes, with the reason (decision 0005). A listed path
 * passes when it is deleted or moved, and fails while it still exists, so the
 * list names only what the reset removed.
 *
 * The base comes from tools/check-base.ts. A repository with no remote default
 * branch has nothing on `main` yet, so the check passes. So does the first
 * push to `main`, whose base is the zero commit.
 */
const migration = /^(?:apps|features|packages)\/(?:.+\/)?migrations\/.+\.sql$/u;

/** The list of migrations that an approved reset deletes. */
export const resetsFile = 'tools/migration-resets.json';

type Reset = { readonly reason: string; readonly decision: string; readonly paths: Array<string> };

/** Whether one entry of the list names its reason, its decision and its paths. */
const isReset = (value: unknown): value is Reset => {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const { reason, decision, paths } = value as Record<string, unknown>;
  return (
    typeof reason === 'string' &&
    reason.trim() !== '' &&
    typeof decision === 'string' &&
    decision.trim() !== '' &&
    Array.isArray(paths) &&
    paths.every((entry) => typeof entry === 'string')
  );
};

/** Each path that an approved reset deletes. A repository with no list has none. */
export function resetPaths(root: string): ReadonlySet<string> {
  const file = path.join(root, resetsFile);
  if (!existsSync(file)) {
    return new Set();
  }
  const parsed: unknown = JSON.parse(readFileSync(file, 'utf-8'));
  const resets: unknown =
    typeof parsed === 'object' && parsed !== null ? Reflect.get(parsed, 'resets') : undefined;
  if (!Array.isArray(resets) || !resets.every(isReset)) {
    throw new Error(
      `${resetsFile} must be { "resets": [{ "reason", "decision", "paths": [...] }] }, each reason and decision filled in.`,
    );
  }
  return new Set(resets.flatMap((reset) => reset.paths));
}

function git(root: string, ...args: Array<string>): string | null {
  const run = Bun.spawnSync(['git', '-C', root, ...args]);
  return run.exitCode === 0 ? run.stdout.toString().trim() : null;
}

function describe(status: string, after: string | undefined): string {
  if (status.startsWith('D')) {
    return 'is deleted';
  }
  if (status.startsWith('R')) {
    return `is renamed to ${after}`;
  }
  return 'is changed';
}

export function checkMigrations(root: string, base: string | null): Array<string> {
  const resets = resetPaths(root);
  const kept = [...resets]
    .filter((file) => existsSync(path.join(root, file)))
    .map(
      (file) =>
        `${file} is in ${resetsFile}, but it still exists. The list names only the migrations that a reset deleted.`,
    );
  if (!base) {
    return kept;
  }
  const listed = git(root, 'diff', '--name-status', '-M', base);
  if (listed === null) {
    throw new Error(`git diff against ${base} failed.`);
  }
  const errors: Array<string> = [...kept];
  for (const line of listed.split('\n').filter(Boolean)) {
    const [status, before, after] = line.split('\t');
    if (status.startsWith('A') || !migration.test(before)) {
      continue;
    }
    if (resets.has(before) && (status.startsWith('D') || status.startsWith('R'))) {
      continue;
    }
    errors.push(`${before} ${describe(status, after)}. It reached main, so it never changes.`);
  }
  return errors;
}

if (import.meta.main) {
  const root = process.cwd();
  const base = findBase(root, process.env.CHECK_BASE);
  const errors = checkMigrations(root, base);
  if (errors.length > 0) {
    console.error(
      [
        `Migration check failed (${errors.length}).`,
        'Restore the merged migration, and write a new migration that makes the change.',
        '',
        ...errors,
      ].join('\n'),
    );
    process.exitCode = 1;
  } else {
    console.log(
      base ? 'No merged migration changed.' : 'No origin/main yet. No migration has merged.',
    );
  }
}
