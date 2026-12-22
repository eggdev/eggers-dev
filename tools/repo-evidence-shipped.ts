import * as RepoEvidencePatterns from '@tools/repo-evidence-patterns';

/*
 * Offline, corroborated squash/rebase-safe shipped verification helpers for
 * `tools/repo-evidence-git.ts`. Runs git with `GIT_NO_LAZY_FETCH=1` and never
 * reads secret paths from git history.
 */

export type GitResult = {
  readonly ok: boolean;
  readonly stdout: string;
  readonly stderr: string;
};

export type CommitEvidence = {
  readonly hash: string;
  readonly committerDate: string;
  readonly subject: string;
  readonly shipped: boolean;
  readonly shippedBy: 'ancestor' | 'subject' | 'ticket' | 'lines' | 'none';
};

export type TargetLogIndex = {
  readonly subjectHashes: ReadonlyMap<string, ReadonlyArray<string>>;
  readonly ticketHashes: ReadonlyMap<string, ReadonlyArray<string>>;
};

export type ShippedContext = {
  readonly root: string;
  readonly targetRef: string;
  readonly relPrefix: string;
  readonly targetIndex: TargetLogIndex;
  readonly commitFilesCache: Map<string, ReadonlyArray<string>>;
  readonly blobCache: Map<string, Set<string> | null>;
  missingObjectsCount: number;
};

const JIRA_KEY_PATTERN = /\b[A-Z]{2,10}-\d+\b/gu;
const LOCAL_ISSUE_PATTERN = /(?<![\w/-])#[1-9]\d*\b/gu;
const GENERIC_SUBJECTS = new Set([
  'wip',
  'fix',
  'fixes',
  'update',
  'updates',
  'cleanup',
  'refactor',
  'initial commit',
  'first commit',
  'minor fix',
  'bug fix',
  'work in progress',
]);

/** Rejects flag-like git ref or range arguments. */
export function assertSafeGitArg(label: string, value: string | undefined): void {
  if (value !== undefined && value.startsWith('-')) {
    throw new Error(`${label} must not start with '-'.`);
  }
}

/** Runs local `git` strictly offline with no lazy fetch and unquoted paths. */
export function runGitOffline(root: string, args: ReadonlyArray<string>): GitResult {
  const result = Bun.spawnSync(['git', '-c', 'core.quotepath=false', ...args], {
    cwd: root,
    env: {
      ...process.env,
      GIT_NO_LAZY_FETCH: '1',
      GIT_TERMINAL_PROMPT: '0',
      GCM_INTERACTIVE: 'never',
      GIT_SSH_COMMAND: 'false',
    },
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  });
  return {
    ok: result.exitCode === 0,
    stdout: new TextDecoder().decode(result.stdout),
    stderr: new TextDecoder().decode(result.stderr),
  };
}

/**
 * Resolves the target release branch for shipped verification: explicit
 * `--branch`, else `origin/HEAD` (preferring the remote-tracking ref over a
 * potentially ahead local branch), else local `main`/`master`/`trunk`, else
 * `null` (never self-verifying an unknown feature branch against `HEAD`).
 */
export function resolveTargetRef(root: string, requested?: string): string | null {
  assertSafeGitArg('branch', requested);
  if (requested !== undefined && requested.trim() !== '') {
    const check = runGitOffline(root, ['rev-parse', '--verify', '--quiet', requested]);
    if (!check.ok) {
      throw new Error(`Git ref "${requested}" was not found in ${root}.`);
    }
    return requested;
  }
  const sym = runGitOffline(root, [
    'symbolic-ref',
    '--quiet',
    '--short',
    'refs/remotes/origin/HEAD',
  ]);
  if (sym.ok) {
    const remoteRef = sym.stdout.trim();
    if (
      remoteRef !== '' &&
      runGitOffline(root, ['rev-parse', '--verify', '--quiet', remoteRef]).ok
    ) {
      return remoteRef;
    }
    const localName = remoteRef.replace(/^origin\//u, '');
    if (
      localName !== '' &&
      runGitOffline(root, ['rev-parse', '--verify', '--quiet', localName]).ok
    ) {
      return localName;
    }
  }
  for (const candidate of ['main', 'master', 'trunk']) {
    if (runGitOffline(root, ['rev-parse', '--verify', '--quiet', candidate]).ok) {
      return candidate;
    }
  }
  return null;
}

export function isMissingObjectError(stderr: string): boolean {
  return /missing|bad object|unable to read|promisor|lazy/iu.test(stderr);
}

/** Extracts Jira-style keys and standalone `#N` issue keys (ignoring `owner/repo#N`). */
export function ticketKeysOf(text: string): string[] {
  const jira = text.match(JIRA_KEY_PATTERN) ?? [];
  const local = text.match(LOCAL_ISSUE_PATTERN) ?? [];
  return [...new Set([...jira, ...local])];
}

function isSubstantiveSubject(subject: string): boolean {
  const trimmed = subject.trim();
  if (trimmed.length < 20) {
    return false;
  }
  if (GENERIC_SUBJECTS.has(trimmed.toLowerCase())) {
    return false;
  }
  return trimmed.split(/\s+/u).length >= 4;
}

function isSubstantiveLine(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 15) {
    return false;
  }
  return !/^(?:\/\/|\/\*|\*|#|<!--|--\s)/u.test(trimmed);
}

/** Parses unified diff (`git show --unified=0`) into substantive added lines by file. */
export function addedLinesFromPatch(patch: string): Map<string, string[]> {
  const byFile = new Map<string, string[]>();
  let currentFile: string | null = null;
  for (const line of patch.split('\n')) {
    if (line.startsWith('+++ b/')) {
      const candidate = line.slice('+++ b/'.length).trim();
      currentFile = RepoEvidencePatterns.isSecretPath(candidate) ? null : candidate;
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

/** Builds a map of target-branch subjects and ticket keys to their commit hashes. */
export function buildTargetLogIndex(root: string, targetRef: string): TargetLogIndex {
  const log = runGitOffline(root, ['log', targetRef, '--format=%H\u001F%s\n%b\u001E']);
  const subjectHashes = new Map<string, string[]>();
  const ticketHashes = new Map<string, string[]>();
  if (!log.ok) {
    return { subjectHashes, ticketHashes };
  }
  for (const entry of log.stdout.split('\u001E')) {
    const trimmed = entry.trim();
    if (trimmed === '') {
      continue;
    }
    const sep = trimmed.indexOf('\u001F');
    if (sep === -1) {
      continue;
    }
    const hash = trimmed.slice(0, sep).trim();
    const rest = trimmed.slice(sep + 1);
    const subject = (rest.split('\n')[0] ?? '').trim();
    if (subject !== '') {
      const list = subjectHashes.get(subject) ?? [];
      list.push(hash);
      subjectHashes.set(subject, list);
    }
    for (const key of ticketKeysOf(rest)) {
      const list = ticketHashes.get(key) ?? [];
      list.push(hash);
      ticketHashes.set(key, list);
    }
  }
  return { subjectHashes, ticketHashes };
}

function nonSecretCommitFiles(ctx: ShippedContext, hash: string): ReadonlyArray<string> {
  const cached = ctx.commitFilesCache.get(hash);
  if (cached !== undefined) {
    return cached;
  }
  const res = runGitOffline(ctx.root, [
    'diff-tree',
    '--root',
    '--no-commit-id',
    '--name-only',
    '-r',
    '-z',
    hash,
  ]);
  const files = res.ok
    ? res.stdout
        .split('\u0000')
        .filter(Boolean)
        .filter((file) => !RepoEvidencePatterns.isSecretPath(file))
        .filter((file) => ctx.relPrefix === '' || file.startsWith(`${ctx.relPrefix}/`))
    : [];
  ctx.commitFilesCache.set(hash, files);
  return files;
}

function hasPostBaseFileOverlap(
  ctx: ShippedContext,
  commitFiles: ReadonlyArray<string>,
  candidateHashes: ReadonlyArray<string>,
  mergeBase: string | null,
): boolean {
  if (commitFiles.length === 0 || mergeBase === null) {
    return false;
  }
  const commitSet = new Set(commitFiles);
  for (const targetHash of candidateHashes) {
    // Reject release commits that already predated the branch's merge-base.
    if (runGitOffline(ctx.root, ['merge-base', '--is-ancestor', targetHash, mergeBase]).ok) {
      continue;
    }
    const targetFiles = nonSecretCommitFiles(ctx, targetHash);
    if (targetFiles.some((file) => commitSet.has(file))) {
      return true;
    }
  }
  return false;
}

function readBlobLines(ctx: ShippedContext, ref: string, file: string): Set<string> | null {
  if (RepoEvidencePatterns.isSecretPath(file)) {
    return null;
  }
  const cacheKey = `${ref}:${file}`;
  const cached = ctx.blobCache.get(cacheKey);
  if (cached !== undefined) {
    return cached;
  }
  const blob = runGitOffline(ctx.root, ['show', cacheKey]);
  if (!blob.ok) {
    if (isMissingObjectError(blob.stderr)) {
      ctx.missingObjectsCount += 1;
    }
    ctx.blobCache.set(cacheKey, null);
    return null;
  }
  const lines = new Set(blob.stdout.split('\n').map((entry) => entry.trim()));
  ctx.blobCache.set(cacheKey, lines);
  return lines;
}

function newlyAddedLineSurvival(
  ctx: ShippedContext,
  hash: string,
  safeFiles: ReadonlyArray<string>,
  mergeBase: string | null,
): boolean {
  if (safeFiles.length === 0 || mergeBase === null) {
    return false;
  }
  const literalPathspecs = safeFiles.map((file) => `:(literal)${file}`);
  const patch = runGitOffline(ctx.root, [
    'show',
    '--format=',
    '--unified=0',
    '--no-color',
    hash,
    '--',
    ...literalPathspecs,
  ]);
  if (!patch.ok) {
    if (isMissingObjectError(patch.stderr)) {
      ctx.missingObjectsCount += 1;
    }
    return false;
  }
  const byFile = addedLinesFromPatch(patch.stdout);
  if (byFile.size === 0) {
    return false;
  }
  const addedPaths = runGitOffline(ctx.root, [
    'diff-tree',
    '--root',
    '--no-commit-id',
    '--diff-filter=A',
    '--name-only',
    '-r',
    '-z',
    hash,
  ]);
  if (!addedPaths.ok) {
    if (isMissingObjectError(addedPaths.stderr)) {
      ctx.missingObjectsCount += 1;
    }
    return false;
  }
  const addedFiles = new Set(addedPaths.stdout.split('\u0000'));
  const hasNewFile = [...byFile.keys()].some((file) => addedFiles.has(file));

  let novelTotal = 0;
  let novelSurvived = 0;

  for (const [file, lines] of byFile) {
    const targetLines = readBlobLines(ctx, ctx.targetRef, file);
    const baseLines = readBlobLines(ctx, mergeBase, file);
    for (const added of lines) {
      if (baseLines?.has(added)) {
        continue;
      }
      novelTotal += 1;
      if (targetLines?.has(added)) {
        novelSurvived += 1;
      }
    }
  }
  const minRequired = hasNewFile ? 1 : 2;
  return novelTotal >= minRequired && novelSurvived / novelTotal >= 0.6;
}

/** Verifies whether one commit shipped on `ctx.targetRef`. */
export function verifyCommitShipped(
  ctx: ShippedContext,
  commit: { readonly hash: string; readonly committerDate: string; readonly subject: string },
): CommitEvidence {
  const isAncestor = runGitOffline(ctx.root, [
    'merge-base',
    '--is-ancestor',
    commit.hash,
    ctx.targetRef,
  ]).ok;
  if (isAncestor) {
    return { ...commit, shipped: true, shippedBy: 'ancestor' };
  }

  const safeFiles = nonSecretCommitFiles(ctx, commit.hash);
  const mergeBaseRes = runGitOffline(ctx.root, ['merge-base', commit.hash, ctx.targetRef]);
  const mergeBase = mergeBaseRes.ok ? mergeBaseRes.stdout.trim() : null;
  const subject = commit.subject.trim();
  if (isSubstantiveSubject(subject)) {
    const matches = ctx.targetIndex.subjectHashes.get(subject);
    if (matches && hasPostBaseFileOverlap(ctx, safeFiles, matches, mergeBase)) {
      return { ...commit, shipped: true, shippedBy: 'subject' };
    }
  }

  const keys = ticketKeysOf(subject);
  for (const key of keys) {
    const matches = ctx.targetIndex.ticketHashes.get(key);
    if (matches && hasPostBaseFileOverlap(ctx, safeFiles, matches, mergeBase)) {
      return { ...commit, shipped: true, shippedBy: 'ticket' };
    }
  }

  if (newlyAddedLineSurvival(ctx, commit.hash, safeFiles, mergeBase)) {
    return { ...commit, shipped: true, shippedBy: 'lines' };
  }
  return { ...commit, shipped: false, shippedBy: 'none' };
}
