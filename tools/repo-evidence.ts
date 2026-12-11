import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

import { collectGitEvidence } from '@tools/repo-evidence-git';
import type { GitEvidence, GitEvidenceOptions } from '@tools/repo-evidence-git';
import {
  IMPORTANT_FILES,
  isSecretFile,
  LANG_BY_EXT,
  MAX_FILE_BYTES,
  MAX_MATCHES_PER_CATEGORY,
  PATTERNS,
  SKIP_DIRS,
  TEXT_EXTS,
} from '@tools/repo-evidence-patterns';

/*
 * Local, read-only, zero-telemetry per-project evidence collector.
 *
 * Combines codebase pattern indexing (adapted from ZhangJYe/repo-resume-miner,
 * MIT) with local git authorship, module reuse, and squash/rebase-safe shipped
 * verification (adapted from austin-rt/resume-agent, MIT). Makes zero network
 * calls and never reads secret `.env` files.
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

function isIncludedFile(name: string): boolean {
  if (isSecretFile(name)) {
    return false;
  }
  const ext = path.extname(name).toLowerCase();
  return TEXT_EXTS.has(ext) || IMPORTANT_FILES.has(name);
}

function walkFiles(current: string, out: Array<string>): void {
  const entries = readdirSync(current, { withFileTypes: true }).toSorted((left, right) =>
    left.name.localeCompare(right.name),
  );
  for (const entry of entries) {
    if (entry.isSymbolicLink()) {
      continue;
    }
    const fullPath = path.join(current, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) {
        walkFiles(fullPath, out);
      }
      continue;
    }
    if (!entry.isFile() || !isIncludedFile(entry.name)) {
      continue;
    }
    const stats = statSync(fullPath);
    if (stats.size > MAX_FILE_BYTES) {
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
  matches: Map<string, Array<EvidenceMatch>>,
  maxPerCategory: number,
): void {
  const lines = text.split('\n');
  for (const [category, regexes] of Object.entries(PATTERNS)) {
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
  const maxPerCategory = options.maxMatchesPerCategory ?? MAX_MATCHES_PER_CATEGORY;
  const files: Array<string> = [];
  walkFiles(root, files);

  const languageCounts = new Map<string, number>();
  const importantFiles: Array<string> = [];
  const matches = new Map<string, Array<EvidenceMatch>>();
  const fileContents = new Map<string, string>();

  for (const fullPath of files) {
    const relPath = path.relative(root, fullPath).split(path.sep).join('/');
    const baseName = path.basename(fullPath);
    const ext = path.extname(baseName).toLowerCase();
    const language = LANG_BY_EXT[ext];
    if (language !== undefined) {
      languageCounts.set(language, (languageCounts.get(language) ?? 0) + 1);
    }
    if (IMPORTANT_FILES.has(baseName) || relPath.startsWith('.github/workflows/')) {
      importantFiles.push(relPath);
    }
    const text = readUtf8IfText(fullPath);
    if (text === null) {
      continue;
    }
    if (options.git && options.git.authors.length > 0) {
      fileContents.set(relPath, text);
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
  const git = options.git ? collectGitEvidence(root, options.git, fileContents) : null;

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
    const outPath = path.resolve(values.output);
    mkdirSync(path.dirname(outPath), { recursive: true });
    writeFileSync(outPath, `${json}\n`, 'utf-8');
  } else {
    process.stdout.write(`${json}\n`);
  }
}
