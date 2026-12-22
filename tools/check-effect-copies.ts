import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * One copy of Effect for the whole checkout. After a lockfile change,
 * `bun install` can keep a stale copy of `effect` or an `@effect/*` package in
 * the `node_modules` folder of one workspace, beside the root copy. Two
 * copies disagree on the internal values of Schema, so a decode across
 * packages returns a Symbol in place of the value. A test then fails far from
 * the cause, and the dev app breaks the same way. This check finds each such
 * copy and stops before the tests, `validate` and `bun run dev` start. See
 * docs/contributing/testing.md#one-copy-of-effect.
 */
const page = 'docs/contributing/testing.md#one-copy-of-effect';

/** The workspace patterns of the root `package.json`, such as `packages/*`. */
function workspacePatterns(root: string): string[] {
  const { workspaces } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf-8'));
  return Array.isArray(workspaces) ? workspaces : (workspaces?.packages ?? []);
}

/**
 * The nearest folder at or above `start` with a `package.json` that lists
 * workspaces, or null. A test run starts in the root or in a workspace.
 */
export function workspaceRoot(start: string): string | null {
  for (let folder = path.resolve(start); ; folder = path.dirname(folder)) {
    const manifest = path.join(folder, 'package.json');
    if (existsSync(manifest) && workspacePatterns(folder).length > 0) {
      return folder;
    }
    if (path.dirname(folder) === folder) {
      return null;
    }
  }
}

/** Each workspace copy of `effect` or an `@effect/*` package, relative to `root`. */
export function checkEffectCopies(root: string): string[] {
  const copies = new Set<string>();
  for (const pattern of workspacePatterns(root)) {
    for (const name of ['effect', '@effect/*']) {
      const glob = new Bun.Glob(`${pattern}/node_modules/${name}/package.json`);
      for (const file of glob.scanSync({ cwd: root, onlyFiles: true })) {
        copies.add(path.dirname(file));
      }
    }
  }
  return [...copies].toSorted();
}

/**
 * The command that removes every install folder and installs again. It names
 * each folder that exists, with no glob: zsh, the macOS default, stops on a
 * glob that matches nothing, and then neither `rm` nor the install runs.
 */
export function reinstallCommand(root: string): string {
  const workspaceFolders = workspacePatterns(root).flatMap((pattern) => [
    ...new Bun.Glob(`${pattern}/node_modules`).scanSync({ cwd: root, onlyFiles: false }),
  ]);
  const folders = ['node_modules', ...workspaceFolders.toSorted()];
  return `rm -rf ${folders.join(' ')} && mise exec -- bun install`;
}

/** The message for the copies at `root`, or null when the root copy is the only one. */
export function effectCopiesFailure(root: string): string | null {
  const copies = checkEffectCopies(root);
  if (copies.length === 0) {
    return null;
  }
  return [
    `Effect check failed: ${copies.length} workspace copies of Effect are beside the root copy.`,
    'Two copies disagree on internal Schema values, so a decode across packages returns a Symbol.',
    'A stale install keeps them. Remove each install folder and install again, from the repository root:',
    '',
    `  ${reinstallCommand(root)}`,
    '',
    `See ${page}.`,
    '',
    ...copies,
  ].join('\n');
}

if (import.meta.main) {
  const failure = effectCopiesFailure(process.cwd());
  if (failure) {
    console.error(failure);
    process.exitCode = 1;
  } else {
    console.log('One copy of Effect.');
  }
}
