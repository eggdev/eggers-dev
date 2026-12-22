import { expect, test } from 'bun:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import * as RepoEvidence from '@tools/repo-evidence';
import * as RepoEvidenceGitFixture from '@tools/repo-evidence-git-fixture';
import * as RepoEvidencePatterns from '@tools/repo-evidence-patterns';
import * as RepoEvidenceShipped from '@tools/repo-evidence-shipped';

/*
 * Offline git evidence verification tests: corroborated shipped detection,
 * default-branch resolution, fixed-string author matching, nested project
 * scoping, rename/Unicode tracking, truncation reporting, and partial-clone
 * no-lazy-fetch safety.
 */

test('verifies shipped commits with corroboration and rejects false positives', () => {
  const root = RepoEvidenceGitFixture.makeTempDir();
  RepoEvidenceGitFixture.git(root, ['init', '-b', 'main']);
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
  RepoEvidenceGitFixture.git(root, ['add', '.']);
  RepoEvidenceGitFixture.git(root, ['commit', '-m', 'Add shared retry helper'], {
    GIT_COMMITTER_DATE: '2025-03-10T12:00:00Z',
  });

  // Rename created file by same author -> should still appear under new path.
  RepoEvidenceGitFixture.git(root, ['mv', 'src/shared/café.ts', 'src/shared/café-v2.ts']);
  RepoEvidenceGitFixture.git(root, ['commit', '-m', 'Rename cafe helper module'], {
    GIT_COMMITTER_DATE: '2025-03-12T12:00:00Z',
  });

  // Unrelated "wip" commit on main so we can test generic subject rejection.
  writeFileSync(path.join(root, 'src/shared/other.ts'), 'export const other = 1;\n');
  RepoEvidenceGitFixture.git(root, ['add', '.']);
  RepoEvidenceGitFixture.git(root, ['commit', '-m', 'wip'], {
    GIT_AUTHOR_EMAIL: 'maintainer@example.com',
    GIT_COMMITTER_EMAIL: 'maintainer@example.com',
    GIT_COMMITTER_DATE: '2025-03-15T12:00:00Z',
  });

  // Commit referencing #1 on main (for testing cross-repo other/repo#1 rejection).
  writeFileSync(path.join(root, 'src/shared/issue.ts'), 'export const issue = 1;\n');
  RepoEvidenceGitFixture.git(root, ['add', '.']);
  RepoEvidenceGitFixture.git(root, ['commit', '-m', 'Resolve issue #1'], {
    GIT_AUTHOR_EMAIL: 'maintainer@example.com',
    GIT_COMMITTER_EMAIL: 'maintainer@example.com',
    GIT_COMMITTER_DATE: '2025-03-16T12:00:00Z',
  });

  // Squashed branch commit with ticket PROJ-42 and overlapping file -> shipped by ticket.
  RepoEvidenceGitFixture.git(root, ['checkout', '-b', 'feat-ticket']);
  mkdirSync(path.join(root, 'src/jobs'), { recursive: true });
  writeFileSync(
    path.join(root, 'src/jobs/sync.ts'),
    'import { runWithRetry } from "../shared/retry";\nexport const runSync = () => runWithRetry(3);\n',
  );
  RepoEvidenceGitFixture.git(root, ['add', '.']);
  RepoEvidenceGitFixture.git(root, ['commit', '-m', 'PROJ-42 wip sync worker'], {
    GIT_COMMITTER_DATE: '2025-04-02T12:00:00Z',
  });

  // Squashed branch commit with novel lines landing on main -> shipped by lines.
  RepoEvidenceGitFixture.git(root, ['checkout', 'main']);
  RepoEvidenceGitFixture.git(root, ['checkout', '-b', 'feat-lines']);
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
  RepoEvidenceGitFixture.git(root, ['add', '.']);
  RepoEvidenceGitFixture.git(root, ['commit', '-m', 'Draft report builder'], {
    GIT_COMMITTER_DATE: '2025-05-15T12:00:00Z',
  });

  // Unmerged false-positive probes: generic "wip", cross-repo "other/repo#1", and line already on main.
  RepoEvidenceGitFixture.git(root, ['checkout', 'main']);
  RepoEvidenceGitFixture.git(root, ['checkout', '-b', 'unmerged-probes']);
  writeFileSync(path.join(root, 'src/shared/unshipped-wip.ts'), 'export const unshippedWip = 1;\n');
  RepoEvidenceGitFixture.git(root, ['add', '.']);
  RepoEvidenceGitFixture.git(root, ['commit', '-m', 'wip'], {
    GIT_COMMITTER_DATE: '2025-06-01T12:00:00Z',
  });

  writeFileSync(
    path.join(root, 'src/shared/cross-repo.ts'),
    'export const crossRepoOnlyFeature = true;\n',
  );
  RepoEvidenceGitFixture.git(root, ['add', '.']);
  RepoEvidenceGitFixture.git(root, ['commit', '-m', 'Follow up on other/repo#1'], {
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
  RepoEvidenceGitFixture.git(root, ['add', '.']);
  RepoEvidenceGitFixture.git(
    root,
    ['commit', '-m', 'Duplicate existing main line on unmerged branch'],
    {
      GIT_COMMITTER_DATE: '2025-06-03T12:00:00Z',
    },
  );

  // Land PROJ-42 and report.ts onto main as squashed commits.
  RepoEvidenceGitFixture.git(root, ['checkout', 'main']);
  mkdirSync(path.join(root, 'src/jobs'), { recursive: true });
  writeFileSync(
    path.join(root, 'src/jobs/sync.ts'),
    'import { runWithRetry } from "../shared/retry";\nexport const runSync = () => runWithRetry(5);\n',
  );
  RepoEvidenceGitFixture.git(root, ['add', 'src/jobs/sync.ts']);
  RepoEvidenceGitFixture.git(root, ['commit', '-m', 'Ship background sync worker (PROJ-42)'], {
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
  RepoEvidenceGitFixture.git(root, ['add', 'src/jobs/report.ts']);
  RepoEvidenceGitFixture.git(root, ['commit', '-m', 'Release reporting module'], {
    GIT_AUTHOR_EMAIL: 'maintainer@example.com',
    GIT_COMMITTER_EMAIL: 'maintainer@example.com',
    GIT_COMMITTER_DATE: '2025-05-20T12:00:00Z',
  });

  // Add an untracked importer that must NOT count toward moduleReuse.
  writeFileSync(
    path.join(root, 'src/jobs/untracked.ts'),
    'import { runWithRetry } from "../shared/retry";\nrunWithRetry(1);\n',
  );

  const index = RepoEvidence.collectRepoEvidence(root, {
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
  const root = RepoEvidenceGitFixture.makeTempDir();
  RepoEvidenceGitFixture.git(root, ['init', '-b', 'trunk']);
  mkdirSync(path.join(root, 'packages/alpha'), { recursive: true });
  mkdirSync(path.join(root, 'packages/beta'), { recursive: true });

  writeFileSync(path.join(root, 'packages/alpha/a.ts'), 'export const a = 1;\n');
  RepoEvidenceGitFixture.git(root, ['add', '.']);
  RepoEvidenceGitFixture.git(root, ['commit', '-m', 'Alpha initial module'], {
    GIT_AUTHOR_EMAIL: 'alex.dev@example.com',
    GIT_COMMITTER_EMAIL: 'alex.dev@example.com',
    GIT_COMMITTER_DATE: '2021-02-01T12:00:00Z',
  });

  // Different author whose email would match regex `alex.dev` if `.` were a wildcard.
  writeFileSync(path.join(root, 'packages/alpha/other.ts'), 'export const other = 1;\n');
  RepoEvidenceGitFixture.git(root, ['add', '.']);
  RepoEvidenceGitFixture.git(root, ['commit', '-m', 'Other author commit'], {
    GIT_AUTHOR_EMAIL: 'alexXdev@example.com',
    GIT_COMMITTER_EMAIL: 'alexXdev@example.com',
    GIT_COMMITTER_DATE: '2022-05-01T12:00:00Z',
  });

  // Sibling package commit by alex.dev that must be excluded when scanning packages/alpha.
  writeFileSync(path.join(root, 'packages/beta/b.ts'), 'export const b = 1;\n');
  RepoEvidenceGitFixture.git(root, ['add', '.']);
  RepoEvidenceGitFixture.git(root, ['commit', '-m', 'Beta sibling work'], {
    GIT_AUTHOR_EMAIL: 'alex.dev@example.com',
    GIT_COMMITTER_EMAIL: 'alex.dev@example.com',
    GIT_COMMITTER_DATE: '2023-06-01T12:00:00Z',
  });

  writeFileSync(path.join(root, 'packages/alpha/a.ts'), 'export const a = 2;\n');
  RepoEvidenceGitFixture.git(root, ['add', '.']);
  RepoEvidenceGitFixture.git(root, ['commit', '-m', 'Alpha later update'], {
    GIT_AUTHOR_EMAIL: 'alex.dev@example.com',
    GIT_COMMITTER_EMAIL: 'alex.dev@example.com',
    GIT_COMMITTER_DATE: '2025-07-01T12:00:00Z',
  });

  const index = RepoEvidence.collectRepoEvidence(path.join(root, 'packages/alpha'), {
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

test('keeps secretariat.json and excludes secret paths from renames and shipped detection', () => {
  const root = RepoEvidenceGitFixture.makeTempDir();
  RepoEvidenceGitFixture.git(root, ['init', '-b', 'main']);
  RepoEvidenceGitFixture.git(root, ['config', 'diff.renames', 'true']);
  const secretPaths = [
    'id_rsa',
    'app-secret.json',
    'my_credentials_prod.json',
    'service-account.json',
    'TLS.PEM',
    'pkg/.ssh/config',
  ];
  mkdirSync(path.join(root, 'pkg/.ssh'), { recursive: true });
  mkdirSync(path.join(root, 'old'));
  mkdirSync(path.join(root, 'new'));
  for (const secret of secretPaths) {
    writeFileSync(path.join(root, secret), 'synthetic fixture\n');
  }
  writeFileSync(path.join(root, 'old/tool.ts'), 'export const tool = true;\n');
  writeFileSync(path.join(root, 'secretariat.json'), '{}\n');
  RepoEvidenceGitFixture.git(root, ['add', '.']);
  RepoEvidenceGitFixture.git(root, ['commit', '-m', 'Add fixture files']);
  RepoEvidenceGitFixture.git(root, ['mv', 'old/tool.ts', 'new/tool.ts']);
  RepoEvidenceGitFixture.git(root, ['commit', '-m', 'Move tool across areas']);
  RepoEvidenceGitFixture.git(root, ['checkout', '-b', 'feature']);
  writeFileSync(
    path.join(root, 'app-secret.json'),
    '{\n  "fixtureMode": "test",\n  "fixtureVersion": 2\n}\n',
  );
  RepoEvidenceGitFixture.git(root, ['commit', '-am', 'Draft app configuration']);
  RepoEvidenceGitFixture.git(root, ['checkout', 'main']);
  RepoEvidenceGitFixture.git(root, ['merge', '--squash', 'feature']);
  RepoEvidenceGitFixture.git(root, ['commit', '-m', 'Release app configuration']);

  const scan = RepoEvidenceShipped.runGitOffline(root, [
    'log',
    'main',
    '-M',
    '--diff-filter=ADR',
    '--name-status',
    '-z',
    '--format=',
    '--',
    '.',
    ...RepoEvidencePatterns.GIT_SECRET_EXCLUDES,
  ]);
  expect(scan.ok).toBe(true);
  expect(scan.stdout).toBe('R100\0old/tool.ts\0new/tool.ts\0A\0old/tool.ts\0A\0secretariat.json\0');

  const { git: evidence } = RepoEvidence.collectRepoEvidence(root, {
    git: { authors: ['alex.dev@example.com'] },
  });
  expect(
    evidence?.commits.find(({ subject }) => subject === 'Draft app configuration'),
  ).toMatchObject({
    shipped: false,
    shippedBy: 'none',
  });
  expect(evidence?.createdFilesSurviving).toEqual(['new/tool.ts', 'secretariat.json']);
  expect(evidence?.topAreas.filter(({ area }) => area !== '(root)')).toEqual([
    { area: 'old', touches: 2 },
    { area: 'new', touches: 1 },
  ]);
});

test.each(['Add release sync queue (PROJ-42)', 'Draft unrelated work for PROJ-42'])(
  'does not ship an unrelated orphan commit even when its lines match: %s',
  (subject) => {
    const root = RepoEvidenceGitFixture.makeTempDir();
    RepoEvidenceGitFixture.git(root, ['init', '-b', 'main']);
    writeFileSync(path.join(root, 'sync.ts'), 'export default null;\n');
    RepoEvidenceGitFixture.git(root, ['add', '.']);
    RepoEvidenceGitFixture.git(root, ['commit', '-m', 'Add release sync queue (PROJ-42)']);

    RepoEvidenceGitFixture.git(root, ['checkout', '--orphan', 'unrelated']);
    writeFileSync(path.join(root, 'sync.ts'), '// Unrelated module\nexport default null;\n');
    RepoEvidenceGitFixture.git(root, ['add', '.']);
    RepoEvidenceGitFixture.git(root, ['commit', '-m', subject]);

    const { git: evidence } = RepoEvidence.collectRepoEvidence(root, {
      git: { authors: ['alex.dev@example.com'] },
    });
    expect(evidence?.targetRef).toBe('main');
    expect(evidence?.commits.find((entry) => entry.shippedBy !== 'ancestor')).toMatchObject({
      subject,
      shipped: false,
      shippedBy: 'none',
    });
  },
);

test('requires two novel lines when modifying a file added earlier on the branch', () => {
  const root = RepoEvidenceGitFixture.makeTempDir();
  RepoEvidenceGitFixture.git(root, ['init', '-b', 'main']);
  RepoEvidenceGitFixture.git(root, ['commit', '--allow-empty', '-m', 'Start main']);
  RepoEvidenceGitFixture.git(root, ['checkout', '-b', 'feature']);
  const file = path.join(root, 'sync.ts');
  writeFileSync(file, 'export const syncEnabled = true;\n');
  RepoEvidenceGitFixture.git(root, ['add', 'sync.ts']);
  RepoEvidenceGitFixture.git(root, ['commit', '-m', 'Draft sync']);
  writeFileSync(file, 'export const syncEnabled = true;\nexport const retryLimit = 3;\n');
  RepoEvidenceGitFixture.git(root, ['commit', '-am', 'Add retry limit']);

  RepoEvidenceGitFixture.git(root, ['checkout', 'main']);
  RepoEvidenceGitFixture.git(root, ['merge', '--squash', 'feature']);
  RepoEvidenceGitFixture.git(root, ['commit', '-m', 'Release sync']);

  const { git: evidence } = RepoEvidence.collectRepoEvidence(root, {
    git: { authors: ['alex.dev@example.com'] },
  });
  const bySubject = new Map(evidence?.commits.map((commit) => [commit.subject, commit]));
  expect(bySubject.get('Draft sync')).toMatchObject({ shipped: true, shippedBy: 'lines' });
  expect(bySubject.get('Add retry limit')).toMatchObject({ shipped: false, shippedBy: 'none' });
});

test('uses both target-ref tsconfigs for reuse in a nested project', () => {
  const root = RepoEvidenceGitFixture.makeTempDir();
  const project = path.join(root, 'packages/app');
  RepoEvidenceGitFixture.git(root, ['init', '-b', 'main']);
  mkdirSync(project, { recursive: true });
  const writeAliases = (first: string, second: string) => {
    writeFileSync(
      path.join(project, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: { paths: { '@tool': [first] } },
      }),
    );
    writeFileSync(
      path.join(project, 'tsconfig.base.json'),
      JSON.stringify({
        compilerOptions: { paths: { '@helper': [second] } },
      }),
    );
  };
  writeAliases('tool.ts', 'helper.ts');
  writeFileSync(path.join(project, 'tool.ts'), 'export const tool = true;\n');
  writeFileSync(path.join(project, 'helper.ts'), 'export const helper = true;\n');
  writeFileSync(
    path.join(project, 'app.ts'),
    'import { tool } from "@tool";\nimport { helper } from "@helper";\n',
  );
  RepoEvidenceGitFixture.git(root, ['add', '.']);
  RepoEvidenceGitFixture.git(root, ['commit', '-m', 'Configure release module aliases']);
  const options = { git: { authors: ['alex.dev@example.com'], branch: 'main' } };
  const before = RepoEvidence.collectRepoEvidence(project, options).git?.moduleReuse;
  expect(before).toEqual([
    { file: 'helper.ts', importers: 1 },
    { file: 'tool.ts', importers: 1 },
  ]);

  RepoEvidenceGitFixture.git(root, ['checkout', '-b', 'feature']);
  writeAliases('unreleased.ts', 'unreleased.ts');
  RepoEvidenceGitFixture.git(root, ['commit', '-am', 'Change aliases only on feature']);
  expect(RepoEvidence.collectRepoEvidence(project, options).git?.moduleReuse).toEqual(before);
});

test('rejects flag-like git ref arguments', () => {
  const root = RepoEvidenceGitFixture.makeTempDir();
  RepoEvidenceGitFixture.git(root, ['init', '-b', 'main']);
  expect(() =>
    RepoEvidence.collectRepoEvidence(root, {
      git: { authors: ['alex.dev@example.com'], branch: '--all' },
    }),
  ).toThrow(/branch must not start with '-'/u);
});
