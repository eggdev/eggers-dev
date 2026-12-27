import {
  closeSync,
  constants,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { collectGitEvidence } from '@tools/repo-evidence-git';
import type { GitEvidence, GitEvidenceOptions } from '@tools/repo-evidence-git';
import * as RepoEvidencePatterns from '@tools/repo-evidence-patterns';
import * as Values from '@tools/values';

/*
 * Local, read-only, zero-telemetry per-project evidence collector.
 *
 * Combines codebase pattern indexing (adapted from ZhangJYe/repo-resume-miner,
 * MIT) with local offline git authorship, module reuse, and corroborated
 * squash/rebase-safe shipped verification (adapted from austin-rt/resume-agent,
 * MIT). Makes zero network calls and never reads secret paths.
 *
 *   mise exec -- bun tools/repo-evidence.ts --root /path/to/repo
 *   mise exec -- bun tools/repo-evidence.ts --root . --author "you@example.com" --pretty
 *   mise exec -- bun tools/repo-evidence.ts --root . --output /tmp/evidence.json
 */

type EvidenceMatch = {
  readonly file: string;
  readonly line: number;
  readonly snippet: string;
};

type RepoEvidenceIndex = {
  readonly root: string;
  readonly fileCount: number;
  readonly languages: Readonly<Record<string, number>>;
  readonly importantFiles: ReadonlyArray<string>;
  readonly evidenceHints: Readonly<Record<string, ReadonlyArray<EvidenceMatch>>>;
  readonly git: GitEvidence | null;
  readonly reminder: string;
};

type CollectRepoOptions = {
  readonly maxMatchesPerCategory?: number;
  readonly git?: GitEvidenceOptions;
};

function isIncludedFile(relPath: string, baseName: string): boolean {
  if (RepoEvidencePatterns.isSecretPath(relPath)) {
    return false;
  }
  const ext = path.extname(baseName).toLowerCase();
  return (
    RepoEvidencePatterns.TEXT_EXTS.has(ext) || RepoEvidencePatterns.IMPORTANT_FILES.has(baseName)
  );
}

function walkFiles(root: string, current: string, out: string[]): void {
  const entries = readdirSync(current, { withFileTypes: true }).toSorted((left, right) =>
    left.name.localeCompare(right.name),
  );
  for (const entry of entries) {
    if (entry.isSymbolicLink()) {
      continue;
    }
    const fullPath = path.join(current, entry.name);
    if (entry.isDirectory()) {
      if (!RepoEvidencePatterns.SKIP_DIRS.has(entry.name.toLowerCase())) {
        walkFiles(root, fullPath, out);
      }
      continue;
    }
    const relPath = path.relative(root, fullPath).split(path.sep).join('/');
    if (!entry.isFile() || !isIncludedFile(relPath, entry.name)) {
      continue;
    }
    const stats = statSync(fullPath);
    if (stats.size > RepoEvidencePatterns.MAX_FILE_BYTES) {
      continue;
    }
    out.push(fullPath);
  }
}

function readUtf8IfText(filePath: string): string | null {
  const buffer = readFileSync(filePath);
  const sampleEnd = Math.min(buffer.length, 4096);
  for (let index = 0; index < sampleEnd; index += 1) {
    if (buffer[index] === 0) {
      return null;
    }
  }
  return buffer.toString('utf-8');
}

function scanFilePatterns(
  relPath: string,
  text: string,
  matches: Map<string, EvidenceMatch[]>,
  maxPerCategory: number,
): void {
  const lines = text.split('\n');
  for (const [category, regexes] of Object.entries(RepoEvidencePatterns.PATTERNS)) {
    const bucket = matches.get(category) ?? [];
    if (bucket.length >= maxPerCategory) {
      continue;
    }
    for (const [index, line] of lines.entries()) {
      if (!regexes.some((regex) => regex.test(line))) {
        continue;
      }
      const snippet = line.trim();
      if (snippet !== '') {
        bucket.push({ file: relPath, line: index + 1, snippet: snippet.slice(0, 220) });
      }
      if (bucket.length >= maxPerCategory) {
        break;
      }
    }
    if (bucket.length > 0) {
      matches.set(category, bucket);
    }
  }
}

/**
 * Writes an evidence report safely: refuses symlinks, refuses paths inside
 * `.git/`, creates exclusively (`O_EXCL`), and enforces owner-only mode `0600`.
 */
export function writeReportSafely(outputPath: string, content: string): string {
  const resolved = path.resolve(outputPath);
  if (resolved.split(path.sep).includes('.git')) {
    throw new Error('Refusing to write output inside a .git directory.');
  }
  const parentDir = path.dirname(resolved);
  let existingAncestor = parentDir;
  while (!existsSync(existingAncestor)) {
    existingAncestor = path.dirname(existingAncestor);
  }
  const realAncestor = realpathSync(existingAncestor);
  if (realAncestor.split(path.sep).includes('.git')) {
    throw new Error('Refusing to write output inside a .git directory.');
  }
  const destinationDir = path.join(realAncestor, path.relative(existingAncestor, parentDir));
  mkdirSync(destinationDir, { recursive: true });
  const realParent = realpathSync(destinationDir);
  if (realParent.split(path.sep).includes('.git')) {
    throw new Error('Refusing to write output inside a .git directory.');
  }
  const finalPath = path.join(realParent, path.basename(resolved));
  try {
    const stat = lstatSync(finalPath);
    if (stat.isSymbolicLink()) {
      throw new Error(`Refusing to write to symlink: ${finalPath}`);
    }
    throw new Error(`Output file already exists (refusing to overwrite): ${finalPath}`);
  } catch (error) {
    const code = Values.errorCode(error);
    if (code !== 'ENOENT') {
      throw error;
    }
  }
  const flags =
    constants.O_CREAT |
    constants.O_EXCL |
    constants.O_WRONLY |
    (typeof constants.O_NOFOLLOW === 'number' ? constants.O_NOFOLLOW : 0);
  const fd = openSync(finalPath, flags, 0o600);
  try {
    writeFileSync(fd, content, 'utf-8');
  } finally {
    closeSync(fd);
  }
  return finalPath;
}

/**
 * Scans a local repository read-only and returns an evidence index for manual
 * inspection before writing project facts or a `bank-import` block.
 */
export function collectRepoEvidence(
  rootInput: string,
  options: CollectRepoOptions = {},
): RepoEvidenceIndex {
  const root = path.resolve(rootInput);
  if (!existsSync(root)) {
    throw new Error(`Repository root does not exist: ${root}`);
  }
  const maxPerCategory =
    options.maxMatchesPerCategory ?? RepoEvidencePatterns.MAX_MATCHES_PER_CATEGORY;
  const files: string[] = [];
  walkFiles(root, root, files);

  const languageCounts = new Map<string, number>();
  const importantFiles: string[] = [];
  const matches = new Map<string, EvidenceMatch[]>();

  for (const fullPath of files) {
    const relPath = path.relative(root, fullPath).split(path.sep).join('/');
    const baseName = path.basename(fullPath);
    const ext = path.extname(baseName).toLowerCase();
    const language = RepoEvidencePatterns.LANG_BY_EXT[ext];
    if (language !== undefined) {
      languageCounts.set(language, (languageCounts.get(language) ?? 0) + 1);
    }
    if (
      RepoEvidencePatterns.IMPORTANT_FILES.has(baseName) ||
      relPath.startsWith('.github/workflows/')
    ) {
      importantFiles.push(relPath);
    }
    const text = readUtf8IfText(fullPath);
    if (text === null) {
      continue;
    }
    scanFilePatterns(relPath, text, matches, maxPerCategory);
  }

  const languages = Object.fromEntries(
    [...languageCounts.entries()].toSorted(
      (left, right) => right[1] - left[1] || left[0].localeCompare(right[0]),
    ),
  );
  const evidenceHints = Object.fromEntries(
    [...matches.entries()].toSorted((left, right) => left[0].localeCompare(right[0])),
  );
  const git = options.git ? collectGitEvidence(root, options.git) : null;

  return {
    root,
    fileCount: files.length,
    languages,
    importantFiles: [...new Set(importantFiles)].toSorted(),
    evidenceHints,
    git,
    reminder:
      'This is an offline evidence index only. Read the matched files and commits before making any resume or knowledge-bank claim.',
  };
}

if (import.meta.main) {
  const { values } = parseArgs({
    args: Bun.argv.slice(2),
    options: {
      root: { type: 'string', default: '.' },
      output: { type: 'string' },
      pretty: { type: 'boolean', default: false },
      author: { type: 'string', multiple: true },
      branch: { type: 'string' },
      since: { type: 'string' },
      until: { type: 'string' },
    },
  });
  const authors = (values.author ?? []).map((entry) => entry.trim()).filter(Boolean);
  const gitOptions: GitEvidenceOptions | undefined =
    authors.length > 0
      ? {
          authors,
          ...(values.branch ? { branch: values.branch } : {}),
          ...(values.since ? { since: values.since } : {}),
          ...(values.until ? { until: values.until } : {}),
        }
      : undefined;
  const data = collectRepoEvidence(values.root, gitOptions ? { git: gitOptions } : {});
  const json = JSON.stringify(data, null, values.pretty || values.output ? 2 : undefined);
  if (values.output) {
    writeReportSafely(values.output, `${json}\n`);
  } else {
    process.stdout.write(`${json}\n`);
  }
}
