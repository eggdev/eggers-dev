import { realpathSync } from 'node:fs';
import path from 'node:path';

import { isSecretPath } from '@tools/repo-evidence-patterns';
import { countModuleReuse } from '@tools/repo-evidence-reuse';
import type { ModuleReuse } from '@tools/repo-evidence-reuse';
import {
  assertSafeGitArg,
  buildTargetLogIndex,
  resolveTargetRef,
  runGitOffline,
  verifyCommitShipped,
} from '@tools/repo-evidence-shipped';
import type { CommitEvidence, ShippedContext } from '@tools/repo-evidence-shipped';

/*
 * Local, strictly offline git authorship, surviving-file rename tracking,
 * module reuse, and corroborated shipped verification for
 * `tools/repo-evidence.ts`. Adapted from `austin-rt/resume-agent` (MIT).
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
  const top = runGitOffline(root, ['rev-parse', '--show-toplevel']);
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
): Array<string> {
  const pathArgs = relPrefix === '' ? [] : ['--', relPrefix];
  const addedLog = runGitOffline(repoRoot, [
    'log',
    targetRef,
    '--no-merges',
    '-F',
    '--regexp-ignore-case',
    '--diff-filter=A',
    '--name-only',
    '-z',
    '--format=',
    ...authorArgs,
    ...rangeArgs,
    ...pathArgs,
  ]);
  const tracked = new Set(
    (addedLog.ok ? addedLog.stdout.split('\u0000').filter(Boolean) : []).filter(
      (file) => !isSecretPath(file),
    ),
  );
  if (tracked.size === 0) {
    return [];
  }

  // Follow renames chronologically on targetRef so files created and later renamed survive.
  const renameLog = runGitOffline(repoRoot, [
    'log',
    targetRef,
    '--reverse',
    '--no-merges',
    '--diff-filter=R',
    '-M',
    '--name-status',
    '-z',
    '--format=',
  ]);
  if (renameLog.ok) {
    const tokens = renameLog.stdout.split('\u0000');
    for (let index = 0; index + 2 < tokens.length;) {
      const status = tokens[index] ?? '';
      if (status.startsWith('R')) {
        const oldPath = tokens[index + 1] ?? '';
        const newPath = tokens[index + 2] ?? '';
        if (tracked.has(oldPath)) {
          tracked.delete(oldPath);
          if (!isSecretPath(newPath)) {
            tracked.add(newPath);
          }
        }
        index += 3;
      } else {
        index += 1;
      }
    }
  }

  return [...tracked]
    .filter((file) => survivingRepoPaths.has(file))
    .map((file) => stripPrefix(file, relPrefix))
    .filter((file): file is string => file !== null)
    .toSorted();
}

function collectTopAreas(
  repoRoot: string,
  targetRef: string,
  relPrefix: string,
  authorArgs: ReadonlyArray<string>,
  rangeArgs: ReadonlyArray<string>,
): Array<{ readonly area: string; readonly touches: number }> {
  const pathArgs = relPrefix === '' ? [] : ['--', relPrefix];
  const touchedLog = runGitOffline(repoRoot, [
    'log',
    targetRef,
    '--no-merges',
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
    if (isSecretPath(rawFile)) {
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
  const allDatesLog = runGitOffline(repoRoot, [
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
 * Collects local git authorship, surviving created files (tracking renames),
 * tracked-only module reuse, and corroborated shipped verification.
 */
export function collectGitEvidence(
  root: string,
  options: GitEvidenceOptions,
  fileContents: ReadonlyMap<string, string>,
): GitEvidence | null {
  if (options.authors.length === 0) {
    return null;
  }
  const inside = runGitOffline(root, ['rev-parse', '--is-inside-work-tree']);
  if (!inside.ok || inside.stdout.trim() !== 'true') {
    return null;
  }
  assertSafeGitArg('branch', options.branch);
  assertSafeGitArg('since', options.since);
  assertSafeGitArg('until', options.until);

  const { repoRoot, relPrefix } = repoRelativePrefix(root);
  const pathArgs = relPrefix === '' ? [] : ['--', relPrefix];
  const authorArgs = options.authors.map((author) => `--author=${author}`);
  const rangeArgs = [
    ...(options.since ? [`--since=${options.since}`] : []),
    ...(options.until ? [`--until=${options.until}`] : []),
  ];

  // Empty repositories have no refs at all; return an explicit empty report.
  const hasAnyRef =
    runGitOffline(repoRoot, ['for-each-ref', '--count=1', '--format=%(refname)']).stdout.trim() !==
    '';
  const targetRef = hasAnyRef ? resolveTargetRef(repoRoot, options.branch) : null;
  const maxCommits = options.maxCommits ?? 250;

  const { totalCommitCount, dateRange } = collectAuthorDateSummary(
    repoRoot,
    hasAnyRef,
    authorArgs,
    rangeArgs,
    pathArgs,
  );

  const log = hasAnyRef
    ? runGitOffline(repoRoot, [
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

  let commits: Array<CommitEvidence> = [];
  let missingObjectsCount = 0;
  let shippedVerificationNote: string | null = null;
  let createdFilesSurviving: Array<string> = [];
  let topAreas: Array<{ readonly area: string; readonly touches: number }> = [];
  let moduleReuse: Array<ModuleReuse> = [];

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
      targetIndex: buildTargetLogIndex(repoRoot, targetRef),
      commitFilesCache: new Map(),
      blobCache: new Map(),
      missingObjectsCount: 0,
    };
    commits = rawCommits.map((commit) => verifyCommitShipped(ctx, commit));
    ({ missingObjectsCount } = ctx);
    if (missingObjectsCount > 0) {
      shippedVerificationNote = `${String(missingObjectsCount)} git object read(s) were skipped because objects are missing locally (offline mode disables lazy fetch).`;
    }

    const treeArgs = ['ls-tree', '-r', '-z', '--name-only', targetRef, ...pathArgs];
    const targetTree = runGitOffline(repoRoot, treeArgs);
    const survivingRepoPaths = new Set(
      (targetTree.ok ? targetTree.stdout.split('\u0000').filter(Boolean) : []).filter(
        (file) => !isSecretPath(file),
      ),
    );
    const trackedLocalPaths = new Set(
      [...survivingRepoPaths]
        .map((file) => stripPrefix(file, relPrefix))
        .filter((file): file is string => file !== null),
    );
    const trackedFileContents = new Map<string, string>();
    for (const [relPath, content] of fileContents) {
      if (trackedLocalPaths.has(relPath)) {
        trackedFileContents.set(relPath, content);
      }
    }

    createdFilesSurviving = collectSurvivingAuthorFiles(
      repoRoot,
      targetRef,
      relPrefix,
      authorArgs,
      rangeArgs,
      survivingRepoPaths,
    );
    topAreas = collectTopAreas(repoRoot, targetRef, relPrefix, authorArgs, rangeArgs);
    moduleReuse = countModuleReuse(createdFilesSurviving, trackedFileContents, root);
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
