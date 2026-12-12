import { expect, test } from 'bun:test';
import path from 'node:path';

import { changedFiles, selectForCi } from '@tools/journeys/ci-selection';
import { journeys } from '@tools/journeys/journeys';
import { productionField } from '@tools/journeys/production';
import { registryFile } from '@tools/lint/import-policy.mjs';
import { inRepo } from '@tools/testing/in-repo';

const root = path.resolve(import.meta.dirname, '../..');
const web = (dir: string) =>
  journeys(dir).filter((item) => item.platform === 'web' && productionField(dir, item) !== 'only');

test('isolated edits keep each product invariant and production-capable development flow', () => {
  const all = web(root);
  const selection = selectForCi(root, all, [
    'README.md',
    'docs/design/example.png',
    'packages/jobs/contract/software-roles.test.ts',
    'tools/journeys/run.test.ts',
  ]);
  const ids = selection.selected.map((journey) => journey.id);
  expect(ids).toContain('one-copy');
  expect(ids).toContain('private-stays-private');
  expect(ids).toContain('nothing-invented');
  expect(ids).toContain('public-page-live');
  expect(ids).not.toContain('stranger-reaches-the-studio');
  expect(ids.length).toBeLessThan(all.length);
});

const sample = {
  'features/app/journeys/first.journey.ts': '',
  'features/app/journeys/other.pw.ts': '',
  'features/app/journeys/login.pw.ts': '/**\n * Core: sign-in\n */',
  'features/app/journeys/keep.pw.ts': '',
  'features/app/journeys/unrelated.pw.ts': '',
  [registryFile]: 'invariants: [{ journey: keep }]',
};

test('run each changed journey once, along with core and invariant checks', async () => {
  await inRepo(sample, (dir) => {
    const result = selectForCi(dir, web(dir), [
      'features/app/journeys/first.journey.ts',
      'features/app/journeys/first.journey.ts',
      'features/app/journeys/other.pw.ts',
    ]);
    expect(result.selected.map((journey) => journey.id).toSorted()).toEqual([
      'first',
      'keep',
      'login',
      'other',
    ]);
  });
});

test('any runtime, deleted, configuration or unknown input forces the full suite', () => {
  const all = web(root);
  expect(selectForCi(root, all, null).selected).toEqual(all);
  expect(selectForCi(root, all, []).selected).toEqual(all);
  for (const file of [
    'apps/app/app/test.test.tsx',
    'apps/api/src/worker.ts',
    'features/studio/journeys/removed.pw.ts',
    'features/studio/screens/profile.tsx',
    'packages/jobs/contract/software-roles.ts',
    'tools/journeys/run.ts',
    'docs/contributing/architecture/primitives.yaml',
    '.github/workflows/ci.yml',
    'bun.lock',
    'files\nREADME.md',
  ]) {
    expect(selectForCi(root, all, ['README.md', file]).selected).toEqual(all);
  }
});

test('unreadable, empty, missing or stale invariant mappings cannot narrow a PR', async () => {
  for (const mapping of [
    '',
    'invariants: [',
    'invariants: []',
    'invariants: [{ journey: gone }]',
  ]) {
    await inRepo({ ...sample, [registryFile]: mapping }, (dir) => {
      const all = web(dir);
      expect(selectForCi(dir, all, ['README.md']).selected).toEqual(all);
    });
  }
});

test('a missing base or history falls back to all journeys', async () => {
  await inRepo({}, (dir) => {
    for (const base of [undefined, '', '--help', 'a'.repeat(40)]) {
      expect(changedFiles(dir, base)).toBeNull();
    }
  });
});

test('the immutable merge base diff includes both sides of a rename to docs', async () => {
  await inRepo({ 'app.ts': 'app' }, (dir) => {
    const git = (...args: Array<string>) => {
      const run = Bun.spawnSync(['git', ...args], { cwd: dir });
      if (run.exitCode !== 0) {
        throw new Error(run.stderr.toString());
      }
      return run.stdout.toString().trim();
    };
    git('init', '-q', '-b', 'main');
    git('config', 'user.name', 'Tests');
    git('config', 'user.email', 'test@example.com');
    git('add', 'app.ts');
    git('commit', '-qm', 'base');
    const base = git('rev-parse', 'HEAD');
    git('mv', 'app.ts', 'README.md');
    git('commit', '-qm', 'move');
    expect(changedFiles(dir, base)?.toSorted()).toEqual(['README.md', 'app.ts']);
    expect(changedFiles(dir, git('rev-parse', 'HEAD'))).toBeNull();
  });
});
