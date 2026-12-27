import { expect, test } from 'bun:test';
import path from 'node:path';

import * as CheckDestructiveAutomation from '@tools/check-destructive-automation';

const repo = path.resolve(import.meta.dir, '..');

test('flags unguarded workflow, shell, and TypeScript cloud deletes and accepts guarded ones', () => {
  expect(
    CheckDestructiveAutomation.findUnguardedDeletes(
      '.github/workflows/bad.yml',
      'jobs:\n  cleanup:\n    steps:\n      - run: neon branches delete "$branch"\n',
    ),
  ).toHaveLength(1);
  expect(
    CheckDestructiveAutomation.findUnguardedDeletes(
      '.github/workflows/ok.yml',
      'jobs:\n  cleanup:\n    steps:\n      - run: |\n          case "$branch" in dev/*) ;; *) exit 1 ;; esac\n          neon branches delete "$branch"\n',
    ),
  ).toEqual([]);
  expect(
    CheckDestructiveAutomation.findUnguardedDeletes(
      'tools/bad.sh',
      'wrangler r2 bucket delete "$bucket"\n',
    ),
  ).toHaveLength(1);
  expect(
    CheckDestructiveAutomation.findUnguardedDeletes(
      'tools/ok.sh',
      'if [[ "$bucket" == preview-* ]]; then\n  wrangler r2 bucket delete "$bucket"\nfi\n',
    ),
  ).toEqual([]);
  expect(
    CheckDestructiveAutomation.findUnguardedDeletes(
      'tools/bad.ts',
      "export function drop(name: string) { return ['neon', 'branches', 'delete', name]; }\n",
    ),
  ).toHaveLength(1);
  expect(
    CheckDestructiveAutomation.findUnguardedDeletes(
      'tools/ok.ts',
      "export function drop(name: string) { guardNeonDelete(name); return ['neon', 'branches', 'delete', name]; }\n",
    ),
  ).toEqual([]);
});

test('the repository passes checkDestructiveAutomation', async () => {
  expect(await CheckDestructiveAutomation.checkDestructiveAutomation(repo)).toEqual([]);
});

test('a guard applies only in its own scope and before the delete', () => {
  const drop = "run(['neon','branches','delete',name]);";
  expect(
    CheckDestructiveAutomation.findUnguardedDeletes(
      'tools/example.ts',
      `if (isPreviewOf(name)) { ${drop} }`,
    ),
  ).toEqual([]);
  for (const source of [
    `function guarded(){ guard(name); } function unsafe(){ ${drop} }`,
    `const guarded = () => guard(name); ${drop}`,
    `(() => { guard(name); })(); ${drop}`,
    `function unsafe(){ { guard(name); } ${drop} }`,
    `function unsafe(){ function nested(){ guard(name); } ${drop} }`,
    `function unsafe(){ ${drop} guard(name); }`,
    "function safe(){ guard(name); } const unsafe = () => run('wrangler delete app');",
  ]) {
    expect(
      CheckDestructiveAutomation.findUnguardedDeletes('tools/example.ts', source),
    ).toHaveLength(1);
  }
  expect(
    CheckDestructiveAutomation.findUnguardedDeletes('tools/example.ts', `guard(name); ${drop}`),
  ).toEqual([]);
});
