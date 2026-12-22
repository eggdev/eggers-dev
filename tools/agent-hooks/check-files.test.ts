import { afterEach, beforeEach, expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { checkFiles } from '@tools/agent-hooks/check-files';

let root = '';

async function write(file: string, content: string) {
  await mkdir(path.join(root, path.dirname(file)), { recursive: true });
  await writeFile(path.join(root, file), content);
}

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'check-files-'));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

test('checkFiles catches suppression comments, file-size caps, docs issues, and workflow errors', async () => {
  await write('AGENTS.md', 'line\n'.repeat(25));
  await write('tools/bad.ts', `// oxlint-${'disable'}-next-line no-var\nexport const x = 1;\n`);
  await write(
    'docs/guide.md',
    'We now support a workflow that explains every single step with far too many words so the sentence length checker catches it cleanly right after an edit.\nSee `docs/missing.md`.\n',
  );
  await write('.github/workflows/bad.yml', 'on: pull_request_target\njobs: {}\n');

  const problems = await checkFiles(root, [
    'AGENTS.md',
    'tools/bad.ts',
    'docs/guide.md',
    '.github/workflows/bad.yml',
  ]);
  expect(problems.some((line) => line.includes('AGENTS.md') && line.includes('budget 20'))).toBe(
    true,
  );
  expect(
    problems.some((line) => line.includes('tools/bad.ts') && line.includes('lint disable')),
  ).toBe(true);
  expect(problems.some((line) => line.includes('docs/guide.md') && line.includes('we now'))).toBe(
    true,
  );
  expect(
    problems.some((line) => line.includes('docs/guide.md') && line.includes('docs/missing.md')),
  ).toBe(true);
  expect(problems.some((line) => line.includes('words'))).toBe(true);
  expect(
    problems.some(
      (line) => line.includes('.github/workflows/bad.yml') && line.includes('pull_request_target'),
    ),
  ).toBe(true);
});

test('checkFiles returns no problems for clean files and ignores missing paths', async () => {
  await write('AGENTS.md', '# Guide\nShort rules.\n');
  await write('tools/clean.ts', 'export const ok = true;\n');
  expect(await checkFiles(root, ['AGENTS.md', 'tools/clean.ts', 'tools/deleted.ts'])).toEqual([]);
});
