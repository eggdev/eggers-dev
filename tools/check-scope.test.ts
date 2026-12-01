import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { checkScope } from '@tools/check-scope';

let root = '';

function git(...args: Array<string>) {
  const run = Bun.spawnSync(['git', '-C', root, ...args]);
  if (run.exitCode !== 0) {
    throw new Error(run.stderr.toString());
  }
  return run.stdout.toString().trim();
}

async function write(file: string, content: string) {
  await mkdir(path.join(root, path.dirname(file)), { recursive: true });
  await writeFile(path.join(root, file), content);
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'scope-'));
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  await write('a.txt', 'one\n');
  git('add', '-A');
  git('commit', '-qm', 'base');
});
afterEach(() => rm(root, { recursive: true, force: true }));

const limits = { max: 5, exclude: ['gen/**'] };

test('a PR compares its own head with its own base', async () => {
  await write('b.txt', 'x\n'.repeat(6));
  git('add', '-A');
  git('commit', '-qm', 'big');
  const base = git('rev-parse', 'HEAD');
  await write('c.txt', 'y\n');
  git('add', '-A');
  git('commit', '-qm', 'small');
  expect(checkScope(root, base, limits, git('rev-parse', 'HEAD'))).toEqual([]);
});

test('deleted lines do not count toward the limit', async () => {
  await write('b.txt', 'x\n'.repeat(50));
  git('add', '-A');
  git('commit', '-qm', 'big file');
  await rm(path.join(root, 'b.txt'));
  await write('a.txt', 'two\n');
  git('add', '-A');
  expect(checkScope(root, 'HEAD', limits)).toEqual([]);
});

test('a change over the limit fails, and excluded files do not count', async () => {
  await write('b.txt', 'x\n'.repeat(6));
  await write('gen/c.txt', 'x\n'.repeat(50));
  git('add', '-A');
  expect(checkScope(root, 'HEAD', limits)).toEqual([
    'The PR adds 6 lines, over the limit of 5. Split it.',
  ]);
  git('rm', '-q', '--cached', 'b.txt');
  await rm(path.join(root, 'b.txt'));
  expect(checkScope(root, 'HEAD', limits)).toEqual([]);
});

test('the generated snapshot of a migration does not count, and its SQL does', async () => {
  await write('packages/x/repo/migrations/1_init/snapshot.json', '{}\n'.repeat(50));
  await write('packages/x/repo/migrations/1_init/migration.sql', 'select 1;\n'.repeat(5));
  git('add', '-A');
  expect(checkScope(root, 'HEAD', limits)).toEqual([]);
  await write('packages/x/repo/migrations/1_init/migration.sql', 'select 1;\n'.repeat(6));
  git('add', '-A');
  expect(checkScope(root, 'HEAD', limits)).toEqual([
    'The PR adds 6 lines, over the limit of 5. Split it.',
  ]);
});
