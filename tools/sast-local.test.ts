import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import * as SastLocal from '@tools/sast-local';

const repo = path.resolve(import.meta.dir, '..');

test('parseSastWorkflow reads the real Semgrep image pin and excluded rules', () => {
  const workflow = readFileSync(path.join(repo, SastLocal.sastWorkflowFile), 'utf-8');
  const parsed = SastLocal.parseSastWorkflow(workflow);
  expect(parsed.image).toMatch(/^semgrep\/semgrep:.*@sha256:[0-9a-f]{64}$/u);
  expect(parsed.excludeRules.length).toBeGreaterThan(0);
  expect(() => SastLocal.parseSastWorkflow('name: empty\njobs: {}\n')).toThrow('IMAGE');
});

test('sastTargetFiles keeps scannable files and drops docs, images, lockfiles and generated folders', () => {
  expect(
    SastLocal.sastTargetFiles([
      'tools/sast-local.ts',
      'docs/guide.md',
      'bun.lock',
      'apps/web/dist/index.js',
      'public/logo.png',
      '.github/workflows/ci.yml',
      'tools/verification/verify.py',
    ]),
  ).toEqual(['.github/workflows/ci.yml', 'tools/sast-local.ts', 'tools/verification/verify.py']);
});

test('buildSemgrepArgs mounts the repo read-only and applies excluded rules', () => {
  const args = SastLocal.buildSemgrepArgs(
    '/repo',
    { image: 'semgrep/semgrep:1.0@sha256:abc', excludeRules: ['rule-a'] },
    ['tools/a.ts'],
  );
  expect(args).toEqual([
    'docker',
    'run',
    '--rm',
    '--volume',
    '/repo:/src:ro',
    '--workdir',
    '/src',
    '--entrypoint',
    'semgrep',
    'semgrep/semgrep:1.0@sha256:abc',
    'scan',
    '--config',
    'p/default',
    '--error',
    '--metrics',
    'off',
    '--disable-version-check',
    '--exclude-rule',
    'rule-a',
    '--',
    'tools/a.ts',
  ]);
  expect(
    SastLocal.buildSemgrepArgs('/repo', { image: 'img', excludeRules: [] }, 'all').includes('--'),
  ).toBe(false);
});
