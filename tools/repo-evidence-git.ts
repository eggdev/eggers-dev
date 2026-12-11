import path from 'node:path';

/*
 * Local git authorship, module reuse, and squash/rebase-safe shipped
 * verification for `tools/repo-evidence.ts`. Uses only the local `git` binary
 * (no network calls, no telemetry, strictly read-only).
 *
 * Shipped verification rules adapted from `austin-rt/resume-agent` (MIT):
 * a commit counts as shipped on `targetRef` when (1) its exact subject appears
 * in `targetRef`'s log, (2) a ticket key in its subject appears in `targetRef`'s
 * log, or (3) at least 60% of its substantive added lines (>= 15 chars) exist in
 * `targetRef`'s current version of those files.
 */

export type GitEvidenceOptions = {
  readonly authors: ReadonlyArray<string>;
  readonly branch?: string;
  readonly since?: string;
  readonly until?: string;
  readonly maxCommits?: number;
};

type CommitEvidence = {
  readonly hash: string;
  readonly committerDate: string;
  readonly subject: string;
  readonly shipped: boolean;
  readonly shippedBy: 'subject' | 'ticket' | 'lines' | 'none';
};

type ModuleReuse = {
  readonly file: string;
  readonly importers: number;
};

export type GitEvidence = {
  readonly targetRef: string;
  readonly authors: ReadonlyArray<string>;
  readonly dateRange: { readonly start: string; readonly end: string } | null;
  readonly commitCount: number;
  readonly verifiedShippedCount: number;
  readonly unverifiedCount: number;
  readonly topAreas: ReadonlyArray<{ readonly area: string; readonly touches: number }>;
  readonly createdFilesSurviving: ReadonlyArray<string>;
  readonly createdTestsSurviving: ReadonlyArray<string>;
  readonly moduleReuse: ReadonlyArray<ModuleReuse>;
  readonly commits: ReadonlyArray<CommitEvidence>;
  readonly note: string;
};

const TICKET_KEY_PATTERN = /\b[A-Z]{2,10}-\d+\b|#[1-9]\d*/gu;
const TEST_PATH_PATTERN = /(?:^|\/)(?:__tests__|tests?|spec)\/|\.(?:test|spec)\.[^.]+$/iu;
const IMPORT_LINE_PATTERN =
  /\b(?:import|export)\b[^'"\n]*['"]([^'"]+)['"]|\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)|\bfrom\s+([\w.]+)\s+import\b/gu;

function runGit(root: string, args: ReadonlyArray<string>): { ok: boolean; stdout: string } {
  const result = Bun.spawnSync(['git', ...args], {
    cwd: root,
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  return {
    ok: result.exitCode === 0,
    stdout: new TextDecoder().decode(result.stdout),
  };
}

function assertSafeRefArg(label: string, value: string | undefined): void {
  if (value !== undefined && value.startsWith('-')) {
    throw new Error(`${label} must not start with '-'.`);
  }
}

function resolveTargetRef(root: string, requested?: string): string {
  assertSafeRefArg('branch', requested);
  if (requested !== undefined && requested.trim() !== '') {
    const check = runGit(root, ['rev-parse', '--verify', '--quiet', requested]);
    if (!check.ok) {
      throw new Error(`Git ref "${requested}" was not found in ${root}.`);
    }
    return requested;
  }
  for (const candidate of ['main', 'master', 'HEAD']) {
    if (runGit(root, ['rev-parse', '--verify', '--quiet', candidate]).ok) {
      return candidate;
    }
  }
  return 'HEAD';
}

function ticketKeysOf(text: string): Array<string> {
  const found = text.match(TICKET_KEY_PATTERN);
  return found ? [...new Set(found)] : [];
}

function isSubstantiveLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 15) {
    return false;
  }
  return !/^(?:\/\/|\/\*|\*|#|<!--|--\s)/u.test(trimmed);
}

/**
 * Parses a unified diff (`git show --unified=0`) into added substantive lines
 * grouped by destination file path.
 */
export function addedLinesFromPatch(patch: string): Map<string, Array<string>> {
  const byFile = new Map<string, Array<string>>();
  let currentFile: string | null = null;
  for (const line of patch.split('\n')) {
    if (line.startsWith('+++ b/')) {
      currentFile = line.slice('+++ b/'.length).trim();
      continue;
    }
    if (line.startsWith('+++ ')) {
      currentFile = null;
      continue;
    }
    if (currentFile !== null && line.startsWith('+') && !line.startsWith('+++')) {
      const content = line.slice(1);
      if (isSubstantiveLine(content)) {
        const list = byFile.get(currentFile) ?? [];
        list.push(content.trim());
        byFile.set(currentFile, list);
      }
    }
  }
  return byFile;
}

function lineSurvivalRatio(
  root: string,
  targetRef: string,
  hash: string,
  blobCache: Map<string, Set<string> | null>,
): number {
  const patch = runGit(root, ['show', '--format=', '--unified=0', '--no-color', hash]);
  if (!patch.ok) {
    return 0;
  }
  const byFile = addedLinesFromPatch(patch.stdout);
  let total = 0;
  let survived = 0;
  for (const [file, lines] of byFile) {
    let targetLines = blobCache.get(file);
    if (targetLines === undefined) {
      const blob = runGit(root, ['show', `${targetRef}:${file}`]);
      targetLines = blob.ok ? new Set(blob.stdout.split('\n').map((entry) => entry.trim())) : null;
      blobCache.set(file, targetLines);
    }
    for (const added of lines) {
      total += 1;
      if (targetLines?.has(added)) {
        survived += 1;
      }
    }
  }
  return total === 0 ? 0 : survived / total;
}

function areaOf(relPath: string): string {
  const parts = relPath.split('/').filter(Boolean);
  if (parts.length <= 1) {
    return '(root)';
  }
  return parts.length >= 3 ? `${parts[0]}/${parts[1]}` : (parts[0] ?? '(root)');
}

function moduleKeyOf(relPath: string): string {
  const withoutExt = relPath.replace(/\.[^/.]+$/u, '');
  return withoutExt.endsWith('/index') ? withoutExt.slice(0, -'/index'.length) : withoutExt;
}

/**
 * Counts how many other files in `fileContents` import each author-created
 * non-test module by matching relative or suffix module paths.
 */
export function countModuleReuse(
  createdFiles: ReadonlyArray<string>,
  fileContents: ReadonlyMap<string, string>,
): Array<ModuleReuse> {
  const candidates = createdFiles.filter((file) => !TEST_PATH_PATTERN.test(file));
  if (candidates.length === 0) {
    return [];
  }
  const importersByFile = new Map<string, Set<string>>();
  const keyToFiles = new Map<string, Array<string>>();
  for (const file of candidates) {
    const key = moduleKeyOf(file);
    const list = keyToFiles.get(key) ?? [];
    list.push(file);
    keyToFiles.set(key, list);
  }
  for (const [sourceFile, content] of fileContents) {
    const sourceDir = path.posix.dirname(sourceFile);
    for (const match of content.matchAll(IMPORT_LINE_PATTERN)) {
      const rawSpec = match[1] ?? match[2] ?? match[3] ?? '';
      if (rawSpec === '') {
        continue;
      }
      const normalized = rawSpec.startsWith('.')
        ? path.posix.normalize(path.posix.join(sourceDir, rawSpec)).replace(/\.[^/.]+$/u, '')
        : rawSpec.replaceAll('.', '/').replace(/\.[^/.]+$/u, '');
      for (const [key, files] of keyToFiles) {
        if (normalized !== key && !key.endsWith(`/${normalized}`)) {
          continue;
        }
        for (const targetFile of files) {
          if (targetFile === sourceFile) {
            continue;
          }
          const set = importersByFile.get(targetFile) ?? new Set<string>();
          set.add(sourceFile);
          importersByFile.set(targetFile, set);
        }
      }
    }
  }
  return [...importersByFile.entries()]
    .map(([file, set]) => ({ file, importers: set.size }))
    .filter((entry) => entry.importers > 0)
    .toSorted(
      (left, right) => right.importers - left.importers || left.file.localeCompare(right.file),
    )
    .slice(0, 30);
}

function collectTargetLogIndex(
  root: string,
  targetRef: string,
): { readonly subjects: Set<string>; readonly tickets: Set<string> } {
  const targetLog = runGit(root, ['log', targetRef, '--format=%s\n%b\u001E']);
  const subjects = new Set<string>();
  const tickets = new Set<string>();
  if (!targetLog.ok) {
    return { subjects, tickets };
  }
  for (const entry of targetLog.stdout.split('\u001E')) {
    const trimmed = entry.trim();
    if (trimmed === '') {
      continue;
    }
    const firstLine = trimmed.split('\n')[0] ?? '';
    subjects.add(firstLine.trim());
    for (const key of ticketKeysOf(trimmed)) {
      tickets.add(key);
    }
  }
  return { subjects, tickets };
}

/**
 * Collects local git authorship, surviving created files, module reuse, and
 * squash/rebase-safe shipped verification for the requested author patterns.
 */
export function collectGitEvidence(
  root: string,
  options: GitEvidenceOptions,
  fileContents: ReadonlyMap<string, string>,
): GitEvidence | null {
  if (options.authors.length === 0) {
    return null;
  }
  const inside = runGit(root, ['rev-parse', '--is-inside-work-tree']);
  if (!inside.ok || inside.stdout.trim() !== 'true') {
    return null;
  }
  assertSafeRefArg('since', options.since);
  assertSafeRefArg('until', options.until);
  const targetRef = resolveTargetRef(root, options.branch);
  const maxCommits = options.maxCommits ?? 250;

  const authorArgs = options.authors.map((author) => `--author=${author}`);
  const rangeArgs = [
    ...(options.since ? [`--since=${options.since}`] : []),
    ...(options.until ? [`--until=${options.until}`] : []),
  ];

  // Collect author's non-merge commits across all local refs so unmerged branches
  // can be checked against targetRef, using committer dates (%cs).
  const log = runGit(root, [
    'log',
    '--all',
    '--no-merges',
    `--max-count=${String(maxCommits)}`,
    '--format=%H\u001F%cs\u001F%s',
    ...authorArgs,
    ...rangeArgs,
  ]);
  const rawCommits = log.ok
    ? log.stdout
        .split('\n')
        .filter(Boolean)
        .map((line) => {
          const [hash = '', committerDate = '', ...rest] = line.split('\u001F');
          return { hash, committerDate, subject: rest.join('\u001F') };
        })
    : [];

  // Target-branch subjects and ticket keys for squash/rebase-safe verification.
  const { subjects: targetSubjects, tickets: targetTickets } = collectTargetLogIndex(
    root,
    targetRef,
  );

  const blobCache = new Map<string, Set<string> | null>();
  const commits: Array<CommitEvidence> = rawCommits.map((commit) => {
    if (targetSubjects.has(commit.subject.trim())) {
      return { ...commit, shipped: true, shippedBy: 'subject' };
    }
    const keys = ticketKeysOf(commit.subject);
    if (keys.some((key) => targetTickets.has(key))) {
      return { ...commit, shipped: true, shippedBy: 'ticket' };
    }
    const survival = lineSurvivalRatio(root, targetRef, commit.hash, blobCache);
    if (survival >= 0.6) {
      return { ...commit, shipped: true, shippedBy: 'lines' };
    }
    return { ...commit, shipped: false, shippedBy: 'none' };
  });

  const months = commits
    .map((commit) => commit.committerDate.slice(0, 7))
    .filter((month) => /^\d{4}-\d{2}$/u.test(month))
    .toSorted();
  const dateRange = months.length > 0 ? { start: months[0] ?? '', end: months.at(-1) ?? '' } : null;

  // Surviving files in targetRef + author-created files + top touched areas.
  const targetTree = runGit(root, ['ls-tree', '-r', '--name-only', targetRef]);
  const survivingSet = new Set(targetTree.ok ? targetTree.stdout.split('\n').filter(Boolean) : []);

  const createdLog = runGit(root, [
    'log',
    targetRef,
    '--no-merges',
    '--diff-filter=A',
    '--name-only',
    '--format=',
    ...authorArgs,
    ...rangeArgs,
  ]);
  const createdFilesSurviving = [
    ...new Set(
      (createdLog.ok ? createdLog.stdout.split('\n').filter(Boolean) : []).filter((file) =>
        survivingSet.has(file),
      ),
    ),
  ].toSorted();
  const createdTestsSurviving = createdFilesSurviving.filter((file) =>
    TEST_PATH_PATTERN.test(file),
  );

  const touchedLog = runGit(root, [
    'log',
    targetRef,
    '--no-merges',
    '--name-only',
    '--format=',
    ...authorArgs,
    ...rangeArgs,
  ]);
  const areaCounts = new Map<string, number>();
  for (const file of touchedLog.ok ? touchedLog.stdout.split('\n').filter(Boolean) : []) {
    const area = areaOf(file);
    areaCounts.set(area, (areaCounts.get(area) ?? 0) + 1);
  }
  const topAreas = [...areaCounts.entries()]
    .map(([area, touches]) => ({ area, touches }))
    .toSorted((left, right) => right.touches - left.touches || left.area.localeCompare(right.area))
    .slice(0, 15);

  const verifiedShippedCount = commits.filter((commit) => commit.shipped).length;
  return {
    targetRef,
    authors: options.authors,
    dateRange,
    commitCount: commits.length,
    verifiedShippedCount,
    unverifiedCount: commits.length - verifiedShippedCount,
    topAreas,
    createdFilesSurviving,
    createdTestsSurviving,
    moduleReuse: countModuleReuse(createdFilesSurviving, fileContents),
    commits: commits.slice(0, 100),
    note: 'Commit and file counts are navigation aids, never resume impact headlines. Inspect matched files and commits before writing claims.',
  };
}
