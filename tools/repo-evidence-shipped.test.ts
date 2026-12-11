import { expect, test } from 'bun:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { collectRepoEvidence } from '@tools/repo-evidence';
import { git, makeTempDir } from '@tools/repo-evidence-git-fixture';
import { readTargetRefCodeContents } from '@tools/repo-evidence-reuse';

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
  writeFileSync(path.join(origin, 'tsconfig.json'), '{"compilerOptions":{"baseUrl":"."}}');
  git(origin, ['add', '.']);
  git(origin, ['commit', '-m', 'Feature branch blob not checked out on main']);
  git(origin, ['checkout', 'main']);

  git(base, ['clone', '--filter=blob:none', `file://${origin}`, partial]);
  // Ensure the local clone has a branch ref to feat-partial without checking out its blobs.
  git(partial, ['branch', 'feat-partial', 'origin/feat-partial']);
  // Break origin URL so any accidental fetch would either fail or show up.
  git(partial, ['remote', 'set-url', 'origin', `file://${path.join(base, 'nonexistent-origin')}`]);

  const { tsconfigTexts, missingObjects } = readTargetRefCodeContents(
    partial,
    'feat-partial',
    '',
    new Set(['tsconfig.json']),
  );
  expect(tsconfigTexts).toEqual([]);
  expect(missingObjects).toBe(1);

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

test.each([
  { subject: 'Ship sync queue logs', shippedBy: 'subject' },
  { subject: 'Log sync queue jobs', shippedBy: 'none' },
  { subject: 'Ship background jobs', shippedBy: 'none' },
  { subject: 'wip', shippedBy: 'none' },
])('applies the substantive subject threshold to "$subject"', ({ subject, shippedBy }) => {
  const root = makeTempDir();
  const file = path.join(root, 'queue.ts');
  git(root, ['init', '-b', 'main']);
  git(root, ['commit', '--allow-empty', '-m', 'Initial release']);
  git(root, ['checkout', '-b', 'feature']);
  writeFileSync(file, 'export const featureQueue = true;\n');
  git(root, ['add', '.']);
  git(root, ['commit', '-m', subject]);
  git(root, ['checkout', 'main']);
  writeFileSync(file, 'export const releaseQueue = true;\n');
  git(root, ['add', '.']);
  git(root, ['commit', '-m', subject], { GIT_AUTHOR_EMAIL: 'maintainer@example.com' });

  const { git: evidence } = collectRepoEvidence(root, {
    git: { authors: ['alex.dev@example.com'] },
  });
  expect(evidence?.commits.find((entry) => entry.subject === subject)?.shippedBy).toBe(shippedBy);
});

test.each([
  { baseline: '', added: 'export let a=1\n', shippedBy: 'none' },
  { baseline: '', added: 'export let a=10\n', shippedBy: 'lines' },
  {
    baseline: 'export let b=20\n',
    added: 'export let a=10\nexport let b=20\n// deliberately long comment\n',
    shippedBy: 'none',
  },
  {
    baseline: 'export let b=20\n',
    added: 'export let a=10\nexport let c=30\n',
    shippedBy: 'lines',
  },
])(
  'applies novel line thresholds to "$baseline" plus "$added"',
  ({ baseline, added, shippedBy }) => {
    const root = makeTempDir();
    const file = path.join(root, 'queue.ts');
    git(root, ['init', '-b', 'main']);
    if (baseline !== '') {
      writeFileSync(file, baseline);
      git(root, ['add', '.']);
    }
    git(root, ['commit', '--allow-empty', '-m', 'Initial release']);
    git(root, ['checkout', '-b', 'feature']);
    writeFileSync(file, baseline + added);
    git(root, ['add', '.']);
    git(root, ['commit', '-m', 'Draft queue changes']);
    git(root, ['checkout', 'main']);
    writeFileSync(file, baseline + added);
    git(root, ['add', '.']);
    git(root, ['commit', '-m', 'Land queue changes'], {
      GIT_AUTHOR_EMAIL: 'maintainer@example.com',
    });

    const { git: evidence } = collectRepoEvidence(root, {
      git: { authors: ['alex.dev@example.com'] },
    });
    expect(
      evidence?.commits.find((entry) => entry.subject === 'Draft queue changes')?.shippedBy,
    ).toBe(shippedBy);
  },
);
