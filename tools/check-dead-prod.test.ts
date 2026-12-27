import { expect, test } from 'bun:test';

import * as Dead from '@tools/check-dead-prod';
import { inRepo } from '@tools/testing/in-repo';

test('production entry points exclude test patterns and literal journeys', () => {
  const workspace = Dead.productionWorkspace({
    entry: [
      'main.ts',
      '**/*.test.{ts,tsx}',
      'a.spec.ts',
      '**/*.{test,spec}.ts',
      'b.pw.ts',
      'journeys/a.journey.ts',
      'testing/helpers.ts',
    ],
    project: ['**/*.ts'],
  });
  expect(workspace.entry).toEqual(['main.ts', '!**/*.{test,spec,pw,journey}.*']);
  expect(workspace.project).toContain('!**/*.{test,spec,pw,journey}.*');
});

test('real Knip reports a file and an export reached only by a test', async () => {
  const result = await inRepo(
    {
      'package.json': '{"name":"fixture","private":true}',
      'knip.jsonc': JSON.stringify({
        workspaces: { '.': { entry: ['main.ts', '**/*.test.ts'], project: ['**/*.ts'] } },
      }),
      'main.ts': "import { live } from './lib'; live();",
      'lib.ts': 'export function live(){} export function stranded(){}',
      'orphan.ts': 'export const lost = 1;',
      'proof.test.ts':
        "import { stranded } from './lib'; import {lost} from './orphan'; stranded(lost);",
    },
    Dead.runKnip,
  );
  expect(result.exitCode).toBe(1);
  expect(result.stdout.toString()).toContain('stranded');
  expect(result.stdout.toString()).toContain('orphan.ts');
});
