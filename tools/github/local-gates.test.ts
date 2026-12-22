import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import * as LocalGates from '@tools/github/local-gates';
import type { Result, Run } from '@tools/github/stack';

let root = '';
const logs: string[] = [];
const originalLog = console.log;

function fake(answers: [string, Partial<Result>][]): Run {
  return (command) => {
    const line = command.join(' ');
    const answer = answers.find(([prefix]) => line.startsWith(prefix))?.[1] ?? {};
    return Promise.resolve({ ok: true, out: '', err: '', ...answer });
  };
}

async function write(file: string, content: string) {
  await mkdir(path.join(root, path.dirname(file)), { recursive: true });
  await writeFile(path.join(root, file), content);
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'local-gates-'));
  logs.length = 0;
  console.log = (...args: unknown[]) => {
    logs.push(args.join(' '));
  };
});

afterEach(async () => {
  console.log = originalLog;
  await rm(root, { recursive: true, force: true });
});

test('droppedProofFiles returns only removed entries that are not re-added', () => {
  const diff = [
    '--- a/LemmaScript-files.txt',
    '+++ b/LemmaScript-files.txt',
    '-packages/a/rule.ts',
    '-packages/b/moved.ts --timeout 10',
    '+packages/b/moved.ts --timeout 20',
  ].join('\n');
  expect(LocalGates.droppedProofFiles(diff)).toEqual(['packages/a/rule.ts']);
});

test('empty diff and missing body file return cleanly', async () => {
  await write('body.md', '## Intent\n\nNothing.\n');
  await LocalGates.checkLocalPrGates(fake([['git diff --name-only', { out: '' }]]), root, {
    base: 'main',
    bodyFile: 'body.md',
  });
  await LocalGates.checkLocalPrGates(
    fake([['git diff --name-only', { out: 'apps/web/src/app.ts\n' }]]),
    root,
    { base: 'main', bodyFile: 'missing.md' },
  );
  expect(logs).toEqual([]);
});

test('proposals and screens gates log notices in observe mode and throw in enforce mode', async () => {
  await write('body.md', '## Intent\n\nSmall tweak.\n');
  await write('clutch.yaml', 'screens:\n  gate: observe\nproposals:\n  gate: observe\n');
  const head = 'a'.repeat(40);
  const run = fake([
    ['git diff --name-only', { out: 'apps/web/src/app.ts\n' }],
    ['git rev-parse HEAD', { out: `${head}\n` }],
  ]);
  await LocalGates.checkLocalPrGates(run, root, { base: 'main', bodyFile: 'body.md' });
  expect(logs.some((line) => line.includes('proposals gate would block'))).toBe(true);
  expect(logs.some((line) => line.includes('screens gate would block'))).toBe(true);

  await write('clutch.yaml', 'screens:\n  gate: enforce\nproposals:\n  gate: enforce\n');
  await expect(
    LocalGates.checkLocalPrGates(run, root, { base: 'main', bodyFile: 'body.md' }),
  ).rejects.toThrow('## Intent section names no direction');

  await write('body.md', '## Intent\n\nroutine: copy tweak\n');
  await expect(
    LocalGates.checkLocalPrGates(run, root, { base: 'main', bodyFile: 'body.md' }),
  ).rejects.toThrow('its body has no screens');
});

test('dropping a LemmaScript-files.txt entry requires an explanation in the PR body', async () => {
  await write('body.md', '## Intent\n\nClean up old proof.\n');
  const run = fake([
    ['git diff --name-only', { out: 'LemmaScript-files.txt\n' }],
    [
      'git diff --unified=0',
      { out: '--- a/LemmaScript-files.txt\n+++ b/LemmaScript-files.txt\n-packages/a/rule.ts\n' },
    ],
  ]);
  await expect(
    LocalGates.checkLocalPrGates(run, root, { base: 'main', bodyFile: 'body.md' }),
  ).rejects.toThrow('packages/a/rule.ts');

  await write(
    'body.md',
    '## Intent\n\nOwner approved dropping packages/a/rule.ts from LemmaScript-files.txt.\n',
  );
  await LocalGates.checkLocalPrGates(run, root, { base: 'main', bodyFile: 'body.md' });
});

test('changed guardrail files print a reminder notice', async () => {
  await write('body.md', '## Intent\n\nTighten lint.\n');
  await write('tools/guardrail-files.json', JSON.stringify({ patterns: ['oxlint.config.ts'] }));
  const run = fake([['git diff --name-only', { out: 'oxlint.config.ts\nREADME.md\n' }]]);
  await LocalGates.checkLocalPrGates(run, root, { base: 'main', bodyFile: 'body.md' });
  expect(logs).toEqual([
    'Guardrail files changed (1): oxlint.config.ts. Give a reason in the PR body for any weakened rule (docs/contributing/review.md#weaker-checks).',
  ]);
});
