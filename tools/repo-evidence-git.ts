import { realpathSync } from 'node:fs';
import path from 'node:path';

import * as RepoEvidencePatterns from '@tools/repo-evidence-patterns';
import * as RepoEvidenceReuse from '@tools/repo-evidence-reuse';
import type { ModuleReuse } from '@tools/repo-evidence-reuse';
import * as RepoEvidenceShipped from '@tools/repo-evidence-shipped';
import type { CommitEvidence, ShippedContext } from '@tools/repo-evidence-shipped';

/*
 * Local, strictly offline git authorship, surviving-file add/delete/rename
 * tracking, release-branch-only module reuse, and corroborated shipped
 * verification for `tools/repo-evidence.ts`. Adapted from
 * `austin-rt/resume-agent` (MIT).
 */

export type GitEvidenceOptions = {
  readonly authors: ReadonlyArray<string>;
  readonly branch?: string;
  readonly since?: string;
  readonly until?: string;
  readonly maxCommits?: number;
};

export type GitEvidence = {
  readonly targetRef: string | null;
  readonly projectPrefix: string;
  readonly authors: ReadonlyArray<string>;
  readonly dateRange: { readonly start: string; readonly end: string } | null;
  readonly totalCommitCount: number;
  readonly inspectedCommitCount: number;
  readonly commitsTruncated: boolean;
  readonly returnedCommitDetailsCount: number;
  readonly commitDetailsTruncated: boolean;
  readonly verifiedShippedCount: number;
  readonly unverifiedCount: number;
  readonly missingObjectsCount: number;
  readonly shippedVerificationNote: string | null;
  readonly topAreas: ReadonlyArray<{ readonly area: string; readonly touches: number }>;
  readonly createdFilesSurviving: ReadonlyArray<string>;
  readonly createdTestsSurviving: ReadonlyArray<string>;
  readonly moduleReuse: ReadonlyArray<ModuleReuse>;
  readonly commits: ReadonlyArray<CommitEvidence>;
  readonly note: string;
};

const TEST_PATH_PATTERN = /(?:^|\/)(?:__tests__|tests?|spec)\/|\.(?:test|spec)\.[^.]+$/iu;
const COMMIT_MARKER = '__COMMIT__';

function areaOf(relPath: string): string {
  const parts = relPath.split('/').filter(Boolean);
  if (parts.length <= 1) {
    return '(root)';
  }
  return parts.length >= 3 ? `${parts[0]}/${parts[1]}` : (parts[0] ?? '(root)');
}

function stripPrefix(repoPath: string, relPrefix: string): string | null {
  if (relPrefix === '') {
    return repoPath;
  }
  return repoPath.startsWith(`${relPrefix}/`) ? repoPath.slice(relPrefix.length + 1) : null;
}

function repoRelativePrefix(root: string): {
  readonly repoRoot: string;
  readonly relPrefix: string;
} {
  const top = RepoEvidenceShipped.runGitOffline(root, ['rev-parse', '--show-toplevel']);
  const repoRoot = top.ok ? realpathSync(top.stdout.trim()) : realpathSync(root);
  const current = realpathSync(root);
  const rel = path.relative(repoRoot, current).split(path.sep).join('/');
  return { repoRoot, relPrefix: rel === '' || rel === '.' ? '' : rel };
}

function collectSurvivingAuthorFiles(
  repoRoot: string,
  targetRef: string,
  relPrefix: string,
  authorArgs: ReadonlyArray<string>,
  rangeArgs: ReadonlyArray<string>,
  survivingRepoPaths: ReadonlySet<string>,
): { readonly files: string[]; readonly missingObjects: number } {
  const authorLog = RepoEvidenceShipped.runGitOffline(repoRoot, [
    'log',
    targetRef,
    '--no-merges',
    '-F',
    '--regexp-ignore-case',
    '--format=%H',
    ...authorArgs,
    ...rangeArgs,
  ]);
  if (!authorLog.ok) {
    return {
      files: [],
      missingObjects: RepoEvidenceShipped.isMissingObjectError(authorLog.stderr) ? 1 : 0,
    };
  }
  const authorHashes = new Set(authorLog.stdout.split('\n').filter(Boolean));
  if (authorHashes.size === 0) {
    return { files: [], missingObjects: 0 };
  }

  // Single chronological A/D/R pass with secret pathspecs excluded so git rename
  // similarity checks never read secret blobs and deleted+recreated paths reset ownership.
  const historyLog = RepoEvidenceShipped.runGitOffline(repoRoot, [
    'log',
    targetRef,
    '--reverse',
    '--no-merges',
    '-M',
    '--diff-filter=ADR',
    '--name-status',
    '-z',
    `--format=${COMMIT_MARKER}%H`,
    '--',
    '.',
    ...RepoEvidencePatterns.GIT_SECRET_EXCLUDES,
  ]);
  if (!historyLog.ok) {
    return {
      files: [],
      missingObjects: RepoEvidenceShipped.isMissingObjectError(historyLog.stderr) ? 1 : 0,
    };
  }

  const tracked = RepoEvidenceReuse.replayAuthorCreatedFiles(
    historyLog.stdout,
    COMMIT_MARKER,
    authorHashes,
  );
  const files = [...tracked]
    .filter((file) => survivingRepoPaths.has(file))
    .map((file) => stripPrefix(file, relPrefix))
    .filter((file): file is string => file !== null)
    .toSorted();
  return { files, missingObjects: 0 };
}

function collectTopAreas(
  repoRoot: string,
  targetRef: string,
  relPrefix: string,
  authorArgs: ReadonlyArray<string>,
  rangeArgs: ReadonlyArray<string>,
): { readonly area: string; readonly touches: number }[] {
  const pathArgs = relPrefix === '' ? [] : ['--', relPrefix];
  const touchedLog = RepoEvidenceShipped.runGitOffline(repoRoot, [
    'log',
    targetRef,
    '--no-merges',
    '--no-renames',
    '-F',
    '--regexp-ignore-case',
    '--name-only',
    '-z',
    '--format=',
    ...authorArgs,
    ...rangeArgs,
    ...pathArgs,
  ]);
  const areaCounts = new Map<string, number>();
  for (const rawFile of touchedLog.ok ? touchedLog.stdout.split('\u0000').filter(Boolean) : []) {
    if (RepoEvidencePatterns.isSecretPath(rawFile)) {
      continue;
    }
    const localFile = stripPrefix(rawFile, relPrefix);
    if (localFile === null) {
      continue;
    }
    const area = areaOf(localFile);
    areaCounts.set(area, (areaCounts.get(area) ?? 0) + 1);
  }
  return [...areaCounts.entries()]
    .map(([area, touches]) => ({ area, touches }))
    .toSorted((left, right) => right.touches - left.touches || left.area.localeCompare(right.area))
    .slice(0, 15);
}

function collectAuthorDateSummary(
  repoRoot: string,
  hasAnyRef: boolean,
  authorArgs: ReadonlyArray<string>,
  rangeArgs: ReadonlyArray<string>,
  pathArgs: ReadonlyArray<string>,
): {
  readonly totalCommitCount: number;
  readonly dateRange: { readonly start: string; readonly end: string } | null;
} {
  if (!hasAnyRef) {
    return { totalCommitCount: 0, dateRange: null };
  }
  const allDatesLog = RepoEvidenceShipped.runGitOffline(repoRoot, [
    'log',
    '--all',
    '--no-merges',
    '-F',
    '--regexp-ignore-case',
    '--format=%cs',
    ...authorArgs,
    ...rangeArgs,
    ...pathArgs,
  ]);
  if (!allDatesLog.ok) {
    throw new Error(`git log failed: ${allDatesLog.stderr.trim()}`);
  }
  const allDates = allDatesLog.stdout.split('\n').filter(Boolean);
  const allMonths = allDates
    .map((date) => date.slice(0, 7))
    .filter((month) => /^\d{4}-\d{2}$/u.test(month))
    .toSorted();
  return {
    totalCommitCount: allDates.length,
    dateRange:
      allMonths.length > 0 ? { start: allMonths[0] ?? '', end: allMonths.at(-1) ?? '' } : null,
  };
}

/**
 * Collects local git authorship, surviving created files (tracking adds,
 * deletes, and renames), release-branch-only module reuse, and corroborated
 * shipped verification.
 */
export function collectGitEvidence(root: string, options: GitEvidenceOptions): GitEvidence | null {
  if (options.authors.length === 0) {
    return null;
  }
  const inside = RepoEvidenceShipped.runGitOffline(root, ['rev-parse', '--is-inside-work-tree']);
  if (!inside.ok || inside.stdout.trim() !== 'true') {
    return null;
  }
  RepoEvidenceShipped.assertSafeGitArg('branch', options.branch);
  RepoEvidenceShipped.assertSafeGitArg('since', options.since);
  RepoEvidenceShipped.assertSafeGitArg('until', options.until);

  const { repoRoot, relPrefix } = repoRelativePrefix(root);
  const pathArgs = relPrefix === '' ? [] : ['--', relPrefix];
  const authorArgs = options.authors.map((author) => `--author=${author}`);
  const rangeArgs = [
    ...(options.since ? [`--since=${options.since}`] : []),
    ...(options.until ? [`--until=${options.until}`] : []),
  ];

  const hasAnyRef =
    RepoEvidenceShipped.runGitOffline(repoRoot, [
      'for-each-ref',
      '--count=1',
      '--format=%(refname)',
    ]).stdout.trim() !== '';
  const targetRef = hasAnyRef
    ? RepoEvidenceShipped.resolveTargetRef(repoRoot, options.branch)
    : null;
  const maxCommits = options.maxCommits ?? 250;

  const { totalCommitCount, dateRange } = collectAuthorDateSummary(
    repoRoot,
    hasAnyRef,
    authorArgs,
    rangeArgs,
    pathArgs,
  );

  const log = hasAnyRef
    ? RepoEvidenceShipped.runGitOffline(repoRoot, [
        'log',
        '--all',
        '--no-merges',
        '-F',
        '--regexp-ignore-case',
        `--max-count=${String(maxCommits)}`,
        '--format=%H\u001F%cs\u001F%s',
        ...authorArgs,
        ...rangeArgs,
        ...pathArgs,
      ])
    : { ok: true, stdout: '', stderr: '' };
  if (!log.ok) {
    throw new Error(`git log failed: ${log.stderr.trim()}`);
  }
  const rawCommits = log.stdout
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [hash = '', committerDate = '', ...rest] = line.split('\u001F');
      return { hash, committerDate, subject: rest.join('\u001F') };
    });

  let commits: CommitEvidence[] = [];
  let missingObjectsCount = 0;
  let shippedVerificationNote: string | null = null;
  let createdFilesSurviving: string[] = [];
  let topAreas: { readonly area: string; readonly touches: number }[] = [];
  let moduleReuse: ModuleReuse[] = [];

  if (targetRef === null) {
    shippedVerificationNote = hasAnyRef
      ? 'No default branch (origin/HEAD, main, master, or trunk) found; pass --branch <ref> to verify shipped commits.'
      : 'Repository has no commits yet.';
    commits = rawCommits.map((commit) => ({ ...commit, shipped: false, shippedBy: 'none' }));
  } else {
    const ctx: ShippedContext = {
      root: repoRoot,
      targetRef,
      relPrefix,
      targetIndex: RepoEvidenceShipped.buildTargetLogIndex(repoRoot, targetRef),
      commitFilesCache: new Map(),
      blobCache: new Map(),
      missingObjectsCount: 0,
    };
    commits = rawCommits.map((commit) => RepoEvidenceShipped.verifyCommitShipped(ctx, commit));
    ({ missingObjectsCount } = ctx);

    const treeArgs = ['ls-tree', '-r', '-z', '--name-only', targetRef, ...pathArgs];
    const targetTree = RepoEvidenceShipped.runGitOffline(repoRoot, treeArgs);
    if (!targetTree.ok && RepoEvidenceShipped.isMissingObjectError(targetTree.stderr)) {
      missingObjectsCount += 1;
    }
    const survivingRepoPaths = new Set(
      (targetTree.ok ? targetTree.stdout.split('\u0000').filter(Boolean) : []).filter(
        (file) => !RepoEvidencePatterns.isSecretPath(file),
      ),
    );

    const surviving = collectSurvivingAuthorFiles(
      repoRoot,
      targetRef,
      relPrefix,
      authorArgs,
      rangeArgs,
      survivingRepoPaths,
    );
    createdFilesSurviving = surviving.files;
    missingObjectsCount += surviving.missingObjects;

    topAreas = collectTopAreas(repoRoot, targetRef, relPrefix, authorArgs, rangeArgs);
    if (createdFilesSurviving.length > 0) {
      const targetContents = RepoEvidenceReuse.readTargetRefCodeContents(
        repoRoot,
        targetRef,
        relPrefix,
        survivingRepoPaths,
      );
      missingObjectsCount += targetContents.missingObjects;
      moduleReuse = RepoEvidenceReuse.countModuleReuse(
        createdFilesSurviving,
        targetContents.contents,
        undefined,
        targetContents.tsconfigTexts,
      );
    }

    if (missingObjectsCount > 0) {
      shippedVerificationNote = `${String(missingObjectsCount)} git object read(s) were skipped because objects are missing locally (offline mode disables lazy fetch).`;
    }
  }

  const createdTestsSurviving = createdFilesSurviving.filter((file) =>
    TEST_PATH_PATTERN.test(file),
  );
  const verifiedShippedCount = commits.filter((commit) => commit.shipped).length;
  const returnedCommits = commits.slice(0, 100);

  return {
    targetRef,
    projectPrefix: relPrefix,
    authors: options.authors,
    dateRange,
    totalCommitCount,
    inspectedCommitCount: commits.length,
    commitsTruncated: totalCommitCount > commits.length,
    returnedCommitDetailsCount: returnedCommits.length,
    commitDetailsTruncated: commits.length > returnedCommits.length,
    verifiedShippedCount,
    unverifiedCount: commits.length - verifiedShippedCount,
    missingObjectsCount,
    shippedVerificationNote,
    topAreas,
    createdFilesSurviving,
    createdTestsSurviving,
    moduleReuse,
    commits: returnedCommits,
    note: 'Commit and file counts are navigation aids, never resume impact headlines. Inspect matched files and commits before writing claims.',
  };
}
