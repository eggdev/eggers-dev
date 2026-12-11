import { afterEach } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const temps: Array<string> = [];

export function makeTempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'repo-evidence-git-'));
  temps.push(dir);
  return dir;
}

afterEach(() => {
  while (temps.length > 0) {
    const dir = temps.pop();
    if (dir !== undefined) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

export function git(
  cwd: string,
  args: ReadonlyArray<string>,
  extraEnv?: Record<string, string>,
): void {
  const result = Bun.spawnSync(['git', ...args], {
    cwd,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Alex Dev',
      GIT_AUTHOR_EMAIL: 'alex.dev@example.com',
      GIT_COMMITTER_NAME: 'Alex Dev',
      GIT_COMMITTER_EMAIL: 'alex.dev@example.com',
      ...extraEnv,
    },
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  if (result.exitCode !== 0) {
    const stderr = new TextDecoder().decode(result.stderr);
    throw new Error(`git ${args.join(' ')} failed: ${stderr}`);
  }
}
