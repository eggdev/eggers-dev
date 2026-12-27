import { expect, test } from 'bun:test';
import path from 'node:path';

import * as Clones from '@tools/check-clones';
import { inRepo } from '@tools/testing/in-repo';

const block = (id: string, lines = 32) =>
  Array.from({ length: lines }, (_, i) => `const ${id}${i}=read(${i});`).join('\n');
test('renamed harnesses form one group across comments and spacing, including within one file', () => {
  const a = block('a');
  const b = block('b').replaceAll('=', ' /* hi */ = ');
  const groups = Clones.cloneGroups({ 'a.test.ts': a, 'b.ts': `// comment\n${b}` });
  expect(Object.values(groups)).toEqual([['a.test.ts:1', 'b.ts:2']]);
  expect(Object.values(Clones.cloneGroups({ 'x.ts': [a, b].join('\n') }))).toEqual([
    ['x.ts:1', 'x.ts:33'],
  ]);
  expect(Clones.cloneGroups({ 'a.ts': a, 'b.ts': `${block('b', 24)}\n// comment\n}\n;` })).toEqual(
    {},
  );
});
test('new fingerprints and additional copies fail even when other groups disappear', () => {
  expect(Clones.growth({ a: 2, b: 3 }, { a: 2 })).toEqual([]);
  expect(Clones.growth({ a: 2, b: 3 }, { a: 3, c: 2 })).toEqual(['a', 'c']);
});

test('the CLI lowers a stale baseline and refuses to admit a new group even with --update', async () => {
  await inRepo(
    { '.clutch/clones-baseline.json': '{"old":2}', 'tools/a.ts': block('a') },
    async (root) => {
      const run = (...args: string[]) =>
        Bun.spawnSync([process.execPath, path.join(import.meta.dir, 'check-clones.ts'), ...args], {
          cwd: root,
          env: { ...process.env, CHECK_BASE: '' },
        });
      expect(Bun.spawnSync(['git', 'init', '-q'], { cwd: root }).exitCode).toBe(0);
      expect(run().stdout.toString()).toContain('--update');
      expect(run('--update').exitCode).toBe(0);
      await Bun.write(path.join(root, 'tools/b.test.ts'), block('b'));
      expect(run().stderr.toString()).toContain('tools/b.test.ts:1');
      expect(run('--update').exitCode).toBe(1);
      expect(await Bun.file(path.join(root, '.clutch/clones-baseline.json')).json()).toEqual({});
    },
  );
});
