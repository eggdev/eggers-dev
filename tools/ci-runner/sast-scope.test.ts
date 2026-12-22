import { expect, test } from 'bun:test';
import { mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { inRepo } from '@tools/testing/in-repo';
import { parse } from 'yaml';

const planner = path.join(import.meta.dir, 'sast-scope.py');
const screen = 'features/notes/web/notes-screen.ts';
const manifest = (version: string) => `{\n  "version": "${version}",\n  "private": true\n}\n`;
const files = {
  [screen]: 'export const title = "A";',
  '.changeset/new.md': 'Release',
  'CHANGELOG.md': '# Changes',
  'package.json': manifest('1.0.0'),
};
const run = {
  event: 'push',
  head_branch: 'main',
  path: '.github/workflows/sast.yml',
  status: 'completed',
  conclusion: 'success',
};
const full = 'mode=full\nfiles=\n';

type Changes = Record<string, string | null>;
function fixture(root: string, changes: Changes, release?: Changes) {
  function git(...args: string[]) {
    const command = Bun.spawnSync(
      [
        'git',
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.invalid',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { cwd: root },
    );
    expect(command.exitCode, command.stderr.toString()).toBe(0);
    return command.stdout.toString().trim();
  }
  function commit(edits: Changes) {
    for (const [file, value] of Object.entries(edits)) {
      const name = path.join(root, file);
      mkdirSync(path.dirname(name), { recursive: true });
      if (value === null) {
        rmSync(name);
      } else if (value === 'link') {
        symlinkSync('projects-screen.ts', name);
      } else {
        writeFileSync(name, value);
      }
    }
    git('add', '-A');
    git('commit', '-qm', 'test');
    return git('rev-parse', 'HEAD');
  }
  git('init', '-q', '-b', 'main');
  const green = commit({});
  const base = release ? commit(release) : green;
  const head = commit(changes);
  const merge = git('commit-tree', 'HEAD^{tree}', '-p', base, '-p', head, '-m', 'merge');
  git('update-ref', 'HEAD', merge);
  return (overrides = {}, env = {}, malformed = false) => {
    const input = JSON.stringify({ ...run, head_sha: green, ...overrides });
    const command = Bun.spawnSync(['python3', '-I', planner], {
      cwd: root,
      env: { ...process.env, BASE_SHA: base, HEAD_SHA: head, GITHUB_SHA: merge, ...env },
      stdin: Buffer.from(malformed ? input.slice(0, -1) : input),
    });
    expect(command.exitCode, command.stderr.toString()).toBe(0);
    return command.stdout.toString();
  };
}

test('only the GitHub merge on the exact green default base permits a file scan', async () => {
  await inRepo(files, (root) => {
    const plan = fixture(root, { [screen]: 'changed', 'README.md': 'docs' });
    expect(plan()).toBe(`mode=changed\nfiles=./${screen}\n`);
    for (const problem of [
      { event: 'pull_request' },
      { head_branch: 'feature' },
      { path: 'another.yml' },
      { status: 'in_progress' },
      { conclusion: 'failure' },
      { head_sha: '0'.repeat(40) },
    ]) {
      expect(plan(problem)).toBe(full);
    }
    expect(plan({}, { HEAD_SHA: 'wrong' })).toBe(full);
    expect(plan({}, { BASE_SHA: 'wrong' })).toBe(full);
    expect(plan({}, { GITHUB_SHA: 'wrong' })).toBe(full);
    expect(plan({}, {}, true)).toBe(full);
  });
});

test('a gallery proposal checks all UI sources, including demo components and native tests', async () => {
  const proposal = [
    'apps/native/src/gallery/proposals/photos.ts',
    'apps/native/src/routes/gallery-group.ts',
    'apps/native/src/screen.ts',
    'apps/native/test/native/photos.test.ts',
    'apps/web/src/gallery/proposals/photos.ts',
    'apps/web/src/routes/gallery.ts',
    'packages/application/runtime/gallery/proposals/photos/rules.ts',
  ];
  await inRepo(files, (root) => {
    const plan = fixture(root, Object.fromEntries(proposal.map((file) => [file, 'export {};'])));
    expect(plan()).toBe(`mode=changed\nfiles=${proposal.map((file) => `./${file}`).join(' ')}\n`);
  });
});

test('a generated release requires the exact parent and scans the version bump too', async () => {
  const release = {
    'package.json': manifest('1.0.1'),
    'CHANGELOG.md': 'notes',
    '.changeset/new.md': null,
  };
  for (const edits of [
    release,
    { ...release, 'package.json': manifest('1.0.1').replace('true', 'false') },
    { ...release, 'other.ts': 'unknown' },
  ]) {
    await inRepo(files, (root) => {
      const plan = fixture(root, { [screen]: 'changed' }, edits);
      expect(plan()).toBe(
        edits === release ? `mode=changed\nfiles=./${screen} ./package.json\n` : full,
      );
    });
  }
});

test('only plain docs can skip, while ambiguous changes scan the tree', async () => {
  await inRepo(files, (root) => {
    expect(fixture(root, { 'README.md': 'docs' })()).toBe('mode=docs\nfiles=\n');
  });
  const cases: Changes[] = [
    { [screen]: null, 'notes.md': files[screen] },
    { [screen]: null },
    { 'apps/web/src/gallery/page.ts': 'link' },
    { 'features/projects/web/secret.ts': 'credentials' },
    { 'features/sign-in/web/form.ts': 'login' },
    { 'packages/sync/ui/query.ts': 'shared' },
    { 'apps/web/src/gallery/injected\nmode=docs.ts': 'code' },
    { 'apps/web/src/gallery/-flag.ts': 'flag' },
    { '.semgrepignore': 'ignore' },
    { 'unknown.ts': 'code' },
    Object.fromEntries(Array.from({ length: 129 }, (_, i) => [`note${i}.md`, 'doc'])),
  ];
  for (const changes of cases) {
    await inRepo(files, (root) => {
      expect(fixture(root, changes)()).toBe(full);
    });
  }
});

const workflow = parse(readFileSync('.github/workflows/sast.yml', 'utf-8')) as {
  jobs: { sast: { steps: { name?: string; uses?: string }[] } };
};
const { steps } = workflow.jobs.sast;

test('the repository SAST workflow pins Semgrep by digest', () => {
  const scan = steps.find((step) => step.name === 'Scan with Semgrep');
  expect(scan?.uses).toMatch(/^docker:\/\/semgrep\/semgrep:.+@sha256:[0-9a-f]{64}$/u);
});
