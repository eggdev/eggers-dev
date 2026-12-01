import { readFileSync } from 'node:fs';
import path from 'node:path';

import { findBase } from '@tools/check-base';
import { parse } from 'yaml';

/**
 * The scope limit of one pull request, for a PR only: it adds at most
 * `pr_size.max` lines of `clutch.yaml`. A larger change is more than one piece
 * of scoped work, so it splits. Deleted lines do not count: a deletion is cheap
 * to review.
 */
/**
 * A lockfile, a screenshot baseline and the snapshot that the migration
 * generator writes next to each migration are not written work. The SQL of a
 * migration still counts.
 */
const alwaysExcluded = ['**/*.lock', '**/__screenshots__/**', '**/migrations/**/snapshot.json'];

export const defaultMax = 1000;

function git(root: string, ...args: Array<string>) {
  const run = Bun.spawnSync(['git', '-C', root, ...args]);
  if (run.exitCode !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${run.stderr.toString()}`);
  }
  return run.stdout.toString().trim();
}

function addedLines(root: string, range: Array<string>, exclude: ReadonlyArray<string>) {
  const skip = [...alwaysExcluded, ...exclude].map((pattern) => new Bun.Glob(pattern));
  let total = 0;
  for (const line of git(root, 'diff', '--numstat', ...range)
    .split('\n')
    .filter(Boolean)) {
    const [added = '0', , file = ''] = line.split('\t');
    if (added !== '-' && !skip.some((glob) => glob.match(file))) {
      total += Number(added);
    }
  }
  return total;
}

export function checkScope(
  root: string,
  base: string,
  limits: { max: number; exclude: ReadonlyArray<string> },
  head: string | null = null,
) {
  const range = head ? [`${base}...${head}`] : [base];
  const errors: Array<string> = [];
  const lines = addedLines(root, range, limits.exclude);
  if (lines > limits.max) {
    errors.push(`The PR adds ${lines} lines, over the limit of ${limits.max}. Split it.`);
  }
  return errors;
}

if (import.meta.main) {
  if (process.env.GITHUB_EVENT_NAME === 'pull_request') {
    const root = process.cwd();
    // GitHub reports a stacked PR's base as the default branch, so CI passes the
    // PR's own base commit and head. Otherwise the check counts the whole stack.
    const base = process.env.SCOPE_BASE ?? findBase(root, process.env.CHECK_BASE);
    const head = process.env.SCOPE_HEAD ?? null;
    const config = parse(readFileSync(path.join(root, 'clutch.yaml'), 'utf-8')) as {
      pr_size?: { max?: number; exclude?: Array<string> };
    } | null;
    if (!base) {
      throw new Error('No base commit, so the scope limit cannot run.');
    }
    const errors = checkScope(
      root,
      base,
      { max: config?.pr_size?.max ?? defaultMax, exclude: config?.pr_size?.exclude ?? [] },
      head,
    );
    if (errors.length > 0) {
      console.error(errors.join('\n'));
      process.exitCode = 1;
    } else {
      console.log('The PR is inside its scope limit.');
    }
  } else {
    console.log('The scope limit applies to a pull request only.');
  }
}
