import { afterEach, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { collectRepoEvidence } from '@tools/repo-evidence';

/*
 * Offline git evidence verification tests: corroborated shipped detection,
 * default-branch resolution, fixed-string author matching, nested project
 * scoping, rename/Unicode tracking, truncation reporting, and partial-clone
 * no-lazy-fetch safety.
 */

const temps: Array<string> = [];

function makeTempDir(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'repo-evidence-git-'));
  temps.push(dir);
  return dir;
}

afterEach(() => {
  while (temps.length > 0) {
    const dir = temps.pop();
    if (dir !== undefined) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

function git(cwd: string, args: ReadonlyArray<string>, extraEnv?: Record<string, string>): void {
  const result = Bun.spawnSync(['git', ...args], {
    cwd,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Alex Dev',
      GIT_AUTHOR_EMAIL: 'alex.dev@example.com',
      GIT_COMMITTER_NAME: 'Alex Dev',
      GIT_COMMITTER_EMAIL: 'alex.dev@example.com',
      ...extraEnv,
    },
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  if (result.exitCode !== 0) {
    const stderr = new TextDecoder().decode(result.stderr);
    throw new Error(`git ${args.join(' ')} failed: ${stderr}`);
  }
}

test('verifies shipped commits with corroboration and rejects false positives', () => {
  const root = makeTempDir();
  git(root, ['init', '-b', 'main']);
  mkdirSync(path.join(root, 'src/shared'), { recursive: true });

  // Direct commit on main (shipped by ancestor) + shared baseline line.
  writeFileSync(
    path.join(root, 'src/shared/retry.ts'),
    [
      'export const sharedBaselineLineForExistingMain = "already-on-main";',
      'export function runWithRetry(attempts: number): boolean {',
      '  return attempts > 0;',
      '}',
    ].join('\n'),
  );
  writeFileSync(path.join(root, 'src/shared/café.ts'), 'export const cafe = true;\n');
  git(root, ['add', '.']);
  git(root, ['commit', '-m', 'Add shared retry helper'], {
    GIT_COMMITTER_DATE: '2025-03-10T12:00:00Z',
  });

  // Rename created file by same author -> should still appear under new path.
  git(root, ['mv', 'src/shared/café.ts', 'src/shared/café-v2.ts']);
  git(root, ['commit', '-m', 'Rename cafe helper module'], {
    GIT_COMMITTER_DATE: '2025-03-12T12:00:00Z',
  });

  // Unrelated "wip" commit on main so we can test generic subject rejection.
  writeFileSync(path.join(root, 'src/shared/other.ts'), 'export const other = 1;\n');
  git(root, ['add', '.']);
  git(root, ['commit', '-m', 'wip'], {
    GIT_AUTHOR_EMAIL: 'maintainer@example.com',
    GIT_COMMITTER_EMAIL: 'maintainer@example.com',
    GIT_COMMITTER_DATE: '2025-03-15T12:00:00Z',
  });

  // Commit referencing #1 on main (for testing cross-repo other/repo#1 rejection).
  writeFileSync(path.join(root, 'src/shared/issue.ts'), 'export const issue = 1;\n');
  git(root, ['add', '.']);
  git(root, ['commit', '-m', 'Resolve issue #1'], {
    GIT_AUTHOR_EMAIL: 'maintainer@example.com',
    GIT_COMMITTER_EMAIL: 'maintainer@example.com',
    GIT_COMMITTER_DATE: '2025-03-16T12:00:00Z',
  });

  // Squashed branch commit with ticket PROJ-42 and overlapping file -> shipped by ticket.
  git(root, ['checkout', '-b', 'feat-ticket']);
  mkdirSync(path.join(root, 'src/jobs'), { recursive: true });
  writeFileSync(
    path.join(root, 'src/jobs/sync.ts'),
    'import { runWithRetry } from "../shared/retry";\nexport const runSync = () => runWithRetry(3);\n',
  );
  git(root, ['add', '.']);
  git(root, ['commit', '-m', 'PROJ-42 wip sync worker'], {
    GIT_COMMITTER_DATE: '2025-04-02T12:00:00Z',
  });

  // Squashed branch commit with novel lines landing on main -> shipped by lines.
  git(root, ['checkout', 'main']);
  git(root, ['checkout', '-b', 'feat-lines']);
  mkdirSync(path.join(root, 'src/jobs'), { recursive: true });
  writeFileSync(
    path.join(root, 'src/jobs/report.ts'),
    [
      'import { runWithRetry } from "../shared/retry";',
      'export function generateMonthlyReport(monthKey: string): string {',
      '  return runWithRetry(2) ? "report:" + monthKey : "failed";',
      '}',
    ].join('\n'),
  );
  git(root, ['add', '.']);
  git(root, ['commit', '-m', 'Draft report builder'], {
    GIT_COMMITTER_DATE: '2025-05-15T12:00:00Z',
  });

  // Unmerged false-positive probes: generic "wip", cross-repo "other/repo#1", and line already on main.
  git(root, ['checkout', 'main']);
  git(root, ['checkout', '-b', 'unmerged-probes']);
  writeFileSync(path.join(root, 'src/shared/unshipped-wip.ts'), 'export const unshippedWip = 1;\n');
  git(root, ['add', '.']);
  git(root, ['commit', '-m', 'wip'], { GIT_COMMITTER_DATE: '2025-06-01T12:00:00Z' });

  writeFileSync(
    path.join(root, 'src/shared/cross-repo.ts'),
    'export const crossRepoOnlyFeature = true;\n',
  );
  git(root, ['add', '.']);
  git(root, ['commit', '-m', 'Follow up on other/repo#1'], {
    GIT_COMMITTER_DATE: '2025-06-02T12:00:00Z',
  });

  writeFileSync(
    path.join(root, 'src/shared/retry.ts'),
    [
      'export const sharedBaselineLineForExistingMain = "already-on-main";',
      'export const sharedBaselineLineForExistingMain = "already-on-main";',
      'export function runWithRetry(attempts: number): boolean {',
      '  return attempts > 0;',
      '}',
    ].join('\n'),
  );
  git(root, ['add', '.']);
  git(root, ['commit', '-m', 'Duplicate existing main line on unmerged branch'], {
    GIT_COMMITTER_DATE: '2025-06-03T12:00:00Z',
  });

  // Land PROJ-42 and report.ts onto main as squashed commits.
  git(root, ['checkout', 'main']);
  mkdirSync(path.join(root, 'src/jobs'), { recursive: true });
  writeFileSync(
    path.join(root, 'src/jobs/sync.ts'),
    'import { runWithRetry } from "../shared/retry";\nexport const runSync = () => runWithRetry(5);\n',
  );
  git(root, ['add', 'src/jobs/sync.ts']);
  git(root, ['commit', '-m', 'Ship background sync worker (PROJ-42)'], {
    GIT_AUTHOR_EMAIL: 'maintainer@example.com',
    GIT_COMMITTER_EMAIL: 'maintainer@example.com',
    GIT_COMMITTER_DATE: '2025-04-05T12:00:00Z',
  });

  writeFileSync(
    path.join(root, 'src/jobs/report.ts'),
    [
      'import { runWithRetry } from "../shared/retry";',
      'export function generateMonthlyReport(monthKey: string): string {',
      '  return runWithRetry(2) ? "report:" + monthKey : "failed";',
      '}',
    ].join('\n'),
  );
  git(root, ['add', 'src/jobs/report.ts']);
  git(root, ['commit', '-m', 'Release reporting module'], {
    GIT_AUTHOR_EMAIL: 'maintainer@example.com',
    GIT_COMMITTER_EMAIL: 'maintainer@example.com',
    GIT_COMMITTER_DATE: '2025-05-20T12:00:00Z',
  });

  // Add an untracked importer that must NOT count toward moduleReuse.
  writeFileSync(
    path.join(root, 'src/jobs/untracked.ts'),
    'import { runWithRetry } from "../shared/retry";\nrunWithRetry(1);\n',
  );

  const index = collectRepoEvidence(root, {
    git: { authors: ['alex.dev@example.com'] },
  });
  expect(index.git?.targetRef).toBe('main');
  expect(index.git?.totalCommitCount).toBe(7);
  expect(index.git?.verifiedShippedCount).toBe(4);
  expect(index.git?.unverifiedCount).toBe(3);

  const bySubject = new Map(index.git?.commits.map((c) => [c.subject, c]));
  expect(bySubject.get('Add shared retry helper')?.shippedBy).toBe('ancestor');
  expect(bySubject.get('Rename cafe helper module')?.shippedBy).toBe('ancestor');
  expect(bySubject.get('PROJ-42 wip sync worker')?.shippedBy).toBe('ticket');
  expect(bySubject.get('Draft report builder')?.shippedBy).toBe('lines');
  expect(bySubject.get('wip')?.shipped).toBe(false);
  expect(bySubject.get('Follow up on other/repo#1')?.shipped).toBe(false);
  expect(bySubject.get('Duplicate existing main line on unmerged branch')?.shipped).toBe(false);

  // Renamed non-ASCII file survives cleanly without octal escaping.
  expect(index.git?.createdFilesSurviving).toEqual([
    'src/shared/café-v2.ts',
    'src/shared/retry.ts',
  ]);
  // Only the 2 tracked importers on main count (not untracked.ts).
  expect(index.git?.moduleReuse).toEqual([{ file: 'src/shared/retry.ts', importers: 2 }]);
});

test('scopes nested projects, uses fixed-string author match, and reports truncation + full dates', () => {
  const root = makeTempDir();
  git(root, ['init', '-b', 'trunk']);
  mkdirSync(path.join(root, 'packages/alpha'), { recursive: true });
  mkdirSync(path.join(root, 'packages/beta'), { recursive: true });

  writeFileSync(path.join(root, 'packages/alpha/a.ts'), 'export const a = 1;\n');
  git(root, ['add', '.']);
  git(root, ['commit', '-m', 'Alpha initial module'], {
    GIT_AUTHOR_EMAIL: 'alex.dev@example.com',
    GIT_COMMITTER_EMAIL: 'alex.dev@example.com',
    GIT_COMMITTER_DATE: '2021-02-01T12:00:00Z',
  });

  // Different author whose email would match regex `alex.dev` if `.` were a wildcard.
  writeFileSync(path.join(root, 'packages/alpha/other.ts'), 'export const other = 1;\n');
  git(root, ['add', '.']);
  git(root, ['commit', '-m', 'Other author commit'], {
    GIT_AUTHOR_EMAIL: 'alexXdev@example.com',
    GIT_COMMITTER_EMAIL: 'alexXdev@example.com',
    GIT_COMMITTER_DATE: '2022-05-01T12:00:00Z',
  });

  // Sibling package commit by alex.dev that must be excluded when scanning packages/alpha.
  writeFileSync(path.join(root, 'packages/beta/b.ts'), 'export const b = 1;\n');
  git(root, ['add', '.']);
  git(root, ['commit', '-m', 'Beta sibling work'], {
    GIT_AUTHOR_EMAIL: 'alex.dev@example.com',
    GIT_COMMITTER_EMAIL: 'alex.dev@example.com',
    GIT_COMMITTER_DATE: '2023-06-01T12:00:00Z',
  });

  writeFileSync(path.join(root, 'packages/alpha/a.ts'), 'export const a = 2;\n');
  git(root, ['add', '.']);
  git(root, ['commit', '-m', 'Alpha later update'], {
    GIT_AUTHOR_EMAIL: 'alex.dev@example.com',
    GIT_COMMITTER_EMAIL: 'alex.dev@example.com',
    GIT_COMMITTER_DATE: '2025-07-01T12:00:00Z',
  });

  const index = collectRepoEvidence(path.join(root, 'packages/alpha'), {
    git: { authors: ['alex.dev@example.com'], maxCommits: 1 },
  });
  expect(index.git?.targetRef).toBe('trunk');
  expect(index.git?.projectPrefix).toBe('packages/alpha');
  expect(index.git?.totalCommitCount).toBe(2);
  expect(index.git?.inspectedCommitCount).toBe(1);
  expect(index.git?.commitsTruncated).toBe(true);
  expect(index.git?.dateRange).toEqual({ start: '2021-02', end: '2025-07' });
  expect(index.git?.createdFilesSurviving).toEqual(['a.ts']);
});

test('unknown default branch does not self-verify a feature branch against HEAD', () => {
  const root = makeTempDir();
  git(root, ['init', '-b', 'custom-prod']);
  writeFileSync(path.join(root, 'app.ts'), 'export const v = 1;\n');
  git(root, ['add', '.']);
  git(root, ['commit', '-m', 'Initial release']);

  git(root, ['checkout', '-b', 'feat-unmerged']);
  writeFileSync(path.join(root, 'feat.ts'), 'export const f = 2;\n');
  git(root, ['add', '.']);
  git(root, ['commit', '-m', 'Unmerged work']);

  const index = collectRepoEvidence(root, {
    git: { authors: ['alex.dev@example.com'] },
  });
  expect(index.git?.targetRef).toBeNull();
  expect(index.git?.verifiedShippedCount).toBe(0);
  expect(index.git?.shippedVerificationNote).toMatch(/pass --branch/u);
});

test('partial blob-filtered clone never lazy-fetches and reports missing objects', () => {
  const base = makeTempDir();
  const origin = path.join(base, 'origin');
  const partial = path.join(base, 'partial');

  mkdirSync(origin, { recursive: true });
  git(origin, ['init', '-b', 'main']);
  git(origin, ['config', 'uploadpack.allowFilter', 'true']);
  writeFileSync(path.join(origin, 'main.ts'), 'export const mainServiceReady = true;\n');
  git(origin, ['add', '.']);
  git(origin, ['commit', '-m', 'Init main']);

  git(origin, ['checkout', '-b', 'feat-partial']);
  writeFileSync(
    path.join(origin, 'extra.ts'),
    'export function partialCloneOnlyFunction(): string {\n  return "historical-blob";\n}\n',
  );
  git(origin, ['add', '.']);
  git(origin, ['commit', '-m', 'Feature branch blob not checked out on main']);
  git(origin, ['checkout', 'main']);

  git(base, ['clone', '--filter=blob:none', `file://${origin}`, partial]);
  // Ensure the local clone has a branch ref to feat-partial without checking out its blobs.
  git(partial, ['branch', 'feat-partial', 'origin/feat-partial']);
  // Break origin URL so any accidental fetch would either fail or show up.
  git(partial, ['remote', 'set-url', 'origin', `file://${path.join(base, 'nonexistent-origin')}`]);

  const index = collectRepoEvidence(partial, {
    git: { authors: ['alex.dev@example.com'], branch: 'main' },
  });
  expect(index.git?.missingObjectsCount).toBeGreaterThan(0);
  expect(index.git?.shippedVerificationNote).toMatch(/missing locally/u);
});

test('rejects pre-base ticket reuse, deleted+recreated ownership, feature-branch reuse, and unpushed local commits', () => {
  const base = makeTempDir();
  const origin = path.join(base, 'origin');
  const work = path.join(base, 'work');

  mkdirSync(origin, { recursive: true });
  git(origin, ['init', '-b', 'custom-prod']);
  mkdirSync(path.join(origin, 'src'), { recursive: true });

  // Closed ticket OLD-99 already on origin/custom-prod + original author's file.
  writeFileSync(path.join(origin, 'src/service.ts'), 'export const svc = 1;\n');
  writeFileSync(path.join(origin, 'src/reused.ts'), 'export const v = 1;\n');
  git(origin, ['add', '.']);
  git(origin, ['commit', '-m', 'Initial service work (OLD-99)']);

  // Delete and independently recreate src/reused.ts by another author.
  git(origin, ['rm', 'src/reused.ts']);
  git(origin, ['commit', '-m', 'Remove legacy reused file'], {
    GIT_AUTHOR_EMAIL: 'maintainer@example.com',
    GIT_COMMITTER_EMAIL: 'maintainer@example.com',
  });
  writeFileSync(path.join(origin, 'src/reused.ts'), 'export const v = 2;\n');
  git(origin, ['add', 'src/reused.ts']);
  git(origin, ['commit', '-m', 'Recreate reused module independently'], {
    GIT_AUTHOR_EMAIL: 'maintainer@example.com',
    GIT_COMMITTER_EMAIL: 'maintainer@example.com',
  });

  git(base, ['clone', `file://${origin}`, work]);

  // Unpushed local commit directly on local custom-prod must NOT verify against origin/custom-prod.
  writeFileSync(path.join(work, 'src/local-only.ts'), 'export const localOnly = true;\n');
  git(work, ['add', '.']);
  git(work, ['commit', '-m', 'Unpushed local commit on custom-prod']);

  // Feature branch follow-up referencing already-closed OLD-99 + feature-only importer.
  git(work, ['checkout', '-b', 'feat-followup', 'origin/custom-prod']);
  writeFileSync(
    path.join(work, 'src/service.ts'),
    'export const svc = 1;\nexport const unshippedFollowup = 2;\n',
  );
  writeFileSync(
    path.join(work, 'src/feature-consumer.ts'),
    'import { svc } from "./service";\nconsole.log(svc);\n',
  );
  git(work, ['add', '.']);
  git(work, ['commit', '-m', 'Follow up tweaks for OLD-99']);

  const index = collectRepoEvidence(work, {
    git: { authors: ['alex.dev@example.com'] },
  });
  expect(index.git?.targetRef).toBe('origin/custom-prod');
  const bySubject = new Map(index.git?.commits.map((c) => [c.subject, c]));
  expect(bySubject.get('Initial service work (OLD-99)')?.shippedBy).toBe('ancestor');
  expect(bySubject.get('Unpushed local commit on custom-prod')?.shipped).toBe(false);
  expect(bySubject.get('Follow up tweaks for OLD-99')?.shipped).toBe(false);
  // src/reused.ts was deleted and recreated by maintainer, so alex.dev no longer owns it.
  expect(index.git?.createdFilesSurviving).toEqual(['src/service.ts']);
  // Feature-branch importer in working tree must NOT count toward origin/custom-prod reuse.
  expect(index.git?.moduleReuse).toEqual([]);
});

test('rejects flag-like git ref arguments', () => {
  const root = makeTempDir();
  git(root, ['init', '-b', 'main']);
  expect(() =>
    collectRepoEvidence(root, { git: { authors: ['alex.dev@example.com'], branch: '--all' } }),
  ).toThrow(/branch must not start with '-'/u);
});
