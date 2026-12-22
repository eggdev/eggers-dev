import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import * as CheckBase from '@tools/check-base';
import * as PathsMjs from '@tools/hooks/paths.mjs';

/**
 * Git passes one line per pushed ref on stdin:
 * `<local ref> <local sha> <remote ref> <remote sha>`. A zero sha means a
 * deleted ref (local) or a new branch (remote).
 */
export type PushedRef = { localSha: string; remoteSha: string };
const zero = /^0+$/u;
const proofConfigFiles = new Set(['LemmaScript-files.txt', 'lemmascript.json', 'tools/proof.ts']);

/** Whether any pushed path touches Dafny proof configs, listed files, or `//@ verify` files. */
export function needsProof(
  paths: string[] | null,
  listedProofFiles: ReadonlyArray<string>,
  hasVerifyAnnotation: (file: string) => boolean = () => false,
): boolean {
  if (!paths?.length) {
    return false;
  }
  const listed = new Set(listedProofFiles);
  return paths.some(
    (file) =>
      proofConfigFiles.has(file) ||
      file.endsWith('.dfy') ||
      file.endsWith('.dfy.gen') ||
      listed.has(file) ||
      (file.endsWith('.ts') && hasVerifyAnnotation(file)),
  );
}

/** Whether to run the local scoped Semgrep scan when its pinned image is cached. */
export function shouldRunLocalSast(paths: string[] | null): boolean {
  return paths === null || (paths.length > 0 && !paths.every(PathsMjs.isDocsOnly));
}

function readListedProofFiles(root: string): string[] {
  const file = path.join(root, 'LemmaScript-files.txt');
  if (!existsSync(file)) {
    return [];
  }
  return readFileSync(file, 'utf-8')
    .split('\n')
    .map((line) => line.trim().split(/\s+/u)[0] ?? '')
    .filter(Boolean);
}

function fileHasVerify(root: string, file: string): boolean {
  const full = path.join(root, file);
  if (!existsSync(full)) {
    return false;
  }
  return /^\s*\/\/@\s*verify\s*$/mu.test(readFileSync(full, 'utf-8'));
}

export const parsePushedRefs = (stdin: string): PushedRef[] =>
  stdin
    .split('\n')
    .map((line) => line.trim().split(/\s+/u))
    .flatMap((parts) => {
      const [, localSha, , remoteSha] = parts;
      return parts.length === 4 && localSha !== undefined && remoteSha !== undefined
        ? [{ localSha, remoteSha }]
        : [];
    });

const git = (...args: string[]) => {
  const run = Bun.spawnSync(['git', ...args]);
  return run.exitCode === 0 ? run.stdout.toString().trim() : null;
};

/** The commit that a pushed ref is compared with: the remote's old tip, or the merge base of a new branch. */
function baseOf({ localSha, remoteSha }: PushedRef) {
  return zero.test(remoteSha) ? CheckBase.defaultBranchBase(process.cwd(), localSha) : remoteSha;
}

/** The paths that each pushed ref changes, or null when Git cannot list them. */
export function changedPaths(refs: PushedRef[]): string[] | null {
  const paths: string[] = [];
  for (const ref of refs) {
    if (zero.test(ref.localSha)) {
      continue;
    }
    const base = baseOf(ref);
    const listed = base
      ? git('diff', '--name-only', base, ref.localSha)
      : git('ls-tree', '-r', '--name-only', ref.localSha);
    if (listed === null) {
      return null;
    }
    paths.push(...listed.split('\n').filter(Boolean));
  }
  return paths;
}

/**
 * The command for a push: `validate --changed` against the base of the one
 * pushed ref, so it checks what the push changes, through Nx, within its
 * parallel limit. A push of several refs compares with the default branch.
 * A push that changes no path, such as a branch deletion, runs nothing.
 * Journeys run at `pr open` for the screens of a change, and on main after
 * the merge, never on a push.
 */
export function pushCommand(refs: PushedRef[], paths: string[] | null) {
  if (paths?.length === 0) {
    return [];
  }
  const pushed = refs.filter((ref) => !zero.test(ref.localSha));
  const base = pushed.length === 1 && pushed[0] ? baseOf(pushed[0]) : null;
  return [process.execPath, 'tools/validate.ts', '--changed', ...(base ? ['--base', base] : [])];
}

/** Nested Git fixtures must select their own repository, not the hook's. */
export function checkEnvironment(environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const localVariables = git('rev-parse', '--local-env-vars');
  if (!localVariables) {
    throw new Error('Cannot isolate repository environment for push checks.');
  }
  const local = new Set(localVariables.split('\n'));
  return Object.fromEntries(Object.entries(environment).filter(([key]) => !local.has(key)));
}

if (import.meta.main) {
  const root = process.cwd();
  const refs = parsePushedRefs(await Bun.stdin.text());
  const paths = changedPaths(refs);
  const command = pushCommand(refs, paths);
  if (command.length === 0) {
    process.exit(0);
  }
  const env = { ...checkEnvironment(process.env), CI: '1' };
  console.log(`pre-push: ${command.slice(1).join(' ')}`);
  const child = Bun.spawnSync(command, {
    env,
    stdout: 'inherit',
    stderr: 'inherit',
  });
  if (child.exitCode !== 0) {
    console.error(
      'pre-push: a check failed. Fix it, then push again. Never push with --no-verify.',
    );
    process.exit(1);
  }
  const runProof = needsProof(paths, readListedProofFiles(root), (file) =>
    fileHasVerify(root, file),
  );
  if (runProof) {
    console.log('pre-push: running proof check');
    const proof = Bun.spawnSync([process.execPath, 'tools/check-proofs.ts'], {
      cwd: root,
      env,
      stdout: 'inherit',
      stderr: 'inherit',
    });
    if (proof.exitCode !== 0) {
      console.error(
        'pre-push: proof check failed. Fix it, then push again. Never push with --no-verify.',
      );
      process.exit(1);
    }
  }
  if (shouldRunLocalSast(paths)) {
    const sast = Bun.spawnSync(
      [process.execPath, 'tools/sast-local.ts', '--changed', '--if-cached'],
      { cwd: root, env, stdout: 'inherit', stderr: 'inherit' },
    );
    if (sast.exitCode !== 0) {
      console.error(
        'pre-push: local Semgrep SAST failed. Fix the finding, then push again. Never push with --no-verify.',
      );
      process.exit(1);
    }
  }
}
