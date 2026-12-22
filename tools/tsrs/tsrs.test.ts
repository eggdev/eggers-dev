import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

import * as Tsrs from '@tools/tsrs/tsrs.mjs';

const root = path.resolve(import.meta.dirname, '..', '..');

test('a workspace import resolves only when it names a file', () => {
  expect(Tsrs.resolves('@repo/sync/runtime/pool')).toBe(true);
  expect(Tsrs.resolves('@features/studio/gate')).toBe(true);
  expect(Tsrs.resolves('@repo/sync/dist/Cause')).toBe(false);
  expect(Tsrs.resolves('effect/Cause')).toBe(true);
});

test('a declaration that 7.0 wrote, with an import that names no file, is caught', () => {
  const written = [
    "import { Schema } from 'effect';",
    'declare const Base: Schema.Class<X, S, import("@repo/sync/dist/Cause").YieldableError>;',
    'declare const Fine: Schema.Class<X, S, import("effect/Cause").YieldableError>;',
    'export declare const row: import("@repo/sync/runtime/pool").Pool;',
  ].join('\n');
  expect(Tsrs.strayImports(written)).toEqual(['@repo/sync/dist/Cause']);
});

test('tsrs-guard runs tsrs, the port of TypeScript 7.1', () => {
  const run = spawnSync(process.execPath, [path.join(root, 'tools/tsrs/tsrs.mjs'), '--version'], {
    encoding: 'utf-8',
  });
  expect(run.stdout).toContain('Version 7.1.');
  expect(run.stdout).toContain('(tsrs 7.1.');
});
