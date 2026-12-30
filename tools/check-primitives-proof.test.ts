import { expect, test } from 'bun:test';
import path from 'node:path';

import * as CheckPrimitivesProof from '@tools/check-primitives-proof';
import { inRepo } from '@tools/testing/in-repo';

test('live repository satisfies all 4/4 hard invariant proof journeys', () => {
  const repoRoot = path.resolve(import.meta.dirname, '..');
  expect(CheckPrimitivesProof.requiredInvariantIds).toHaveLength(4);
  expect(CheckPrimitivesProof.checkPrimitivesProof(repoRoot)).toEqual([]);
});

test('fails closed when an invariant is missing, draft, unasserted, or fails its recorded measure', async () => {
  const registry = [
    'version: 1',
    'groups:',
    '  - id: product',
    '    name: Product',
    'primitives: []',
    'invariants:',
    '  - id: one-copy',
    '    summary: Same data.',
    '    docs: [docs/intent.md]',
    '    journey: one-copy',
    '  - id: private-stays-private',
    '    summary: Private data stays private.',
    '    docs: [docs/intent.md]',
    '    journey: private-stays-private',
    '  - id: only-the-owner-writes',
    '    summary: Only owner writes.',
    '    docs: [docs/intent.md]',
    '    journey: not-written',
    '',
  ].join('\n');

  await inRepo(
    {
      'docs/contributing/architecture/primitives.yaml': registry,
      'features/studio/journeys/one-copy.pw.ts': [
        '/**',
        ' * one-copy: Draft journey.',
        ' * State: draft',
        ' */',
        'export {};',
      ].join('\n'),
      'features/studio/journeys/private-stays-private.pw.ts': [
        '/**',
        ' * private-stays-private: Retained journey.',
        ' * State: retained',
        ' */',
        "test('renders heading', async ({ page }) => { await expect(page).toHaveURL('/'); });",
      ].join('\n'),
      'test-results/journeys/measures/private-stays-private.json': JSON.stringify({
        schemaVersion: 1,
        journey: 'private-stays-private',
        runs: [{ platform: 'web', device: 'Phone', result: 'failed', attempts: [] }],
      }),
    },
    (root) => {
      const problems = CheckPrimitivesProof.checkPrimitivesProof(root, {
        requirePassedMeasures: true,
      });
      expect(problems.some((p) => p.includes('nothing-invented'))).toBe(true);
      expect(problems.some((p) => p.includes('only-the-owner-writes'))).toBe(true);
      expect(problems.some((p) => p.includes('State: draft'))).toBe(true);
      expect(problems.some((p) => p.includes('no executable assertions'))).toBe(true);
      expect(problems.some((p) => p.includes('missing passed journey measure'))).toBe(true);
      expect(problems.some((p) => p.includes('did not pass on Phone'))).toBe(true);
    },
  );
});

test('Production: only invariant journeys do not fail --require-passed-measures during local/CI --all runs', async () => {
  const registry = [
    'version: 1',
    'groups:',
    '  - id: product',
    '    name: Product',
    'primitives: []',
    'invariants:',
    '  - id: one-copy',
    '    summary: Same data.',
    '    docs: [docs/intent.md]',
    '    journey: one-copy',
    '  - id: private-stays-private',
    '    summary: Private data stays private.',
    '    docs: [docs/intent.md]',
    '    journey: one-copy',
    '  - id: only-the-owner-writes',
    '    summary: Only owner writes.',
    '    docs: [docs/intent.md]',
    '    journey: live-gate',
    '  - id: nothing-invented',
    '    summary: Grounded claims.',
    '    docs: [docs/intent.md]',
    '    journey: one-copy',
    '',
  ].join('\n');

  await inRepo(
    {
      'docs/contributing/architecture/primitives.yaml': registry,
      'features/studio/journeys/one-copy.pw.ts': [
        '/**',
        ' * one-copy: Retained journey.',
        ' * State: retained',
        ' */',
        "test('renders heading', async ({ page }) => { await expect(page).toHaveURL('/'); });",
      ].join('\n'),
      'features/studio/journeys/live-gate.pw.ts': [
        '/**',
        ' * live-gate: Live Access check.',
        ' * State: retained',
        ' * Production: only',
        ' */',
        "test('refuses stranger', async ({ page }) => { await expect(page).toHaveURL('/'); });",
      ].join('\n'),
      'test-results/journeys/measures/one-copy.json': JSON.stringify({
        schemaVersion: 1,
        journey: 'one-copy',
        runs: [
          {
            platform: 'web',
            device: 'Phone',
            result: 'passed',
            attempts: [{ device: 'Phone', retry: 0, status: 'passed', durationMs: 500 }],
          },
        ],
      }),
    },
    (root) => {
      expect(
        CheckPrimitivesProof.checkPrimitivesProof(root, { requirePassedMeasures: true }),
      ).toEqual([]);
      expect(
        CheckPrimitivesProof.checkPrimitivesProof(root, { requireProductionMeasures: true })[0],
      ).toContain('live-gate.json: missing passed journey measure');
    },
  );
});
