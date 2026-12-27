import { lstatSync, readFileSync } from 'node:fs';
import path from 'node:path';

import * as RepoEvidencePatterns from '@tools/repo-evidence-patterns';
import * as RepoEvidenceShipped from '@tools/repo-evidence-shipped';
import * as Values from '@tools/values';

/*
 * Accurate local module-reuse counter for `tools/repo-evidence-git.ts`.
 * Resolves JS/TS relative imports (including explicit and implicit directory
 * index modules), TypeScript `tsconfig` path aliases (supporting JSONC comments
 * and trailing commas, never following symlinks), and Python relative and
 * package-qualified imports without matching ambiguous bare package names.
 */

export type ModuleReuse = {
  readonly file: string;
  readonly importers: number;
};

type TsPathRule = {
  readonly hasWildcard: boolean;
  readonly prefix: string;
  readonly suffix: string;
  readonly targets: ReadonlyArray<{ readonly prefix: string; readonly suffix: string }>;
};

const TEST_PATH_PATTERN = /(?:^|\/)(?:__tests__|tests?|spec)\/|\.(?:test|spec)\.[^.]+$/iu;
const REUSE_SOURCE_EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py']);
const TSCONFIG_NAMES = new Set(['tsconfig.json', 'tsconfig.base.json']);
const JS_IMPORT_PATTERN =
  /\b(?:import|export)\b[^'"\n]*['"]([^'"]+)['"]|\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/gu;
const PY_FROM_PATTERN = /^\s*from\s+(\.+[\w.]*|[\w.]+)\s+import\s+([^\n#]+)/gmu;
const PY_IMPORT_PATTERN = /^\s*import\s+([\w.,\s]+)/gmu;

function parseJsonc(text: string): unknown {
  // Strip block comments, line comments outside strings, and trailing commas.
  const withoutComments = text.replaceAll(
    /"(?:\\.|[^"\\])*"|\/\*[\s\S]*?\*\/|\/\/[^\n]*/gu,
    (match) => (match.startsWith('"') ? match : ''),
  );
  const withoutTrailingCommas = withoutComments.replaceAll(
    /"(?:\\.|[^"\\])*"|,(?=\s*[}\]])/gu,
    (match) => (match.startsWith('"') ? match : ''),
  );
  return JSON.parse(withoutTrailingCommas);
}

function splitWildcard(pattern: string): {
  readonly hasWildcard: boolean;
  readonly prefix: string;
  readonly suffix: string;
} {
  const star = pattern.indexOf('*');
  if (star === -1) {
    return { hasWildcard: false, prefix: pattern, suffix: '' };
  }
  return { hasWildcard: true, prefix: pattern.slice(0, star), suffix: pattern.slice(star + 1) };
}

function readWorkingTreeTsconfigs(root: string | undefined): string[] {
  const texts: string[] = [];
  if (!root) {
    return texts;
  }
  for (const name of TSCONFIG_NAMES) {
    const file = path.join(root, name);
    try {
      if (lstatSync(file, { throwIfNoEntry: false })?.isFile()) {
        texts.push(readFileSync(file, 'utf-8'));
      }
    } catch {
      // Unreadable tsconfigs do not prevent evidence indexing.
    }
  }
  return texts;
}

function loadTsPathRules(texts: ReadonlyArray<string>): TsPathRule[] {
  const rules: TsPathRule[] = [];
  for (const text of texts) {
    try {
      const parsed = parseJsonc(text);
      const options = Values.fields(Values.fields(parsed)['compilerOptions']);
      const { paths } = options;
      if (!Values.isRecord(paths)) {
        continue;
      }
      const baseUrl = (typeof options['baseUrl'] === 'string' ? options['baseUrl'] : '.').replace(
        /^\.\//u,
        '',
      );
      for (const [alias, targets] of Object.entries(paths)) {
        if (!Array.isArray(targets)) {
          continue;
        }
        const key = splitWildcard(alias);
        const mapped = targets.map((target) => {
          const joined = path.posix.normalize(path.posix.join(baseUrl, target));
          const split = splitWildcard(joined.replace(/^\.\//u, ''));
          return { prefix: split.prefix, suffix: split.suffix };
        });
        rules.push({
          hasWildcard: key.hasWildcard,
          prefix: key.prefix,
          suffix: key.suffix,
          targets: mapped,
        });
      }
    } catch {
      // Malformed tsconfig should never crash evidence indexing.
    }
  }
  return rules;
}

function moduleKeysOf(relPath: string): string[] {
  const withoutExt = relPath.replace(/\.[^/.]+$/u, '');
  const keys = [withoutExt];
  if (withoutExt.endsWith('/index')) {
    keys.push(withoutExt.slice(0, -'/index'.length));
  }
  if (withoutExt.endsWith('/__init__')) {
    keys.push(withoutExt.slice(0, -'/__init__'.length));
  }
  return keys;
}

function resolveJsSpecifier(
  spec: string,
  sourceDir: string,
  tsRules: ReadonlyArray<TsPathRule>,
): string[] {
  const clean = spec.replace(/[?#].*$/u, '');
  if (clean.startsWith('.')) {
    const joined = path.posix.normalize(path.posix.join(sourceDir, clean));
    const stripped = joined.replace(/^\.\//u, '').replace(/\.[^/.]+$/u, '');
    return [stripped];
  }
  const results: string[] = [];
  for (const rule of tsRules) {
    if (!rule.hasWildcard) {
      if (clean === rule.prefix) {
        for (const target of rule.targets) {
          const candidate = target.prefix.replace(/^\.\//u, '').replace(/\.[^/.]+$/u, '');
          results.push(path.posix.normalize(candidate));
        }
      }
      continue;
    }
    if (
      clean.startsWith(rule.prefix) &&
      clean.endsWith(rule.suffix) &&
      clean.length >= rule.prefix.length + rule.suffix.length
    ) {
      const middle = clean.slice(rule.prefix.length, clean.length - rule.suffix.length);
      for (const target of rule.targets) {
        const candidate = `${target.prefix}${middle}${target.suffix}`
          .replace(/^\.\//u, '')
          .replace(/\.[^/.]+$/u, '');
        results.push(path.posix.normalize(candidate));
      }
    }
  }
  return results;
}

function resolvePythonImports(content: string, sourceDir: string): string[] {
  const resolved: string[] = [];
  for (const match of content.matchAll(PY_FROM_PATTERN)) {
    const rawModule = match[1] ?? '';
    const importedNames = (match[2] ?? '')
      .split(',')
      .map(
        (part) =>
          part
            .trim()
            .split(/\s+as\s+/u)[0]
            ?.trim() ?? '',
      )
      .filter((name) => /^[\w]+$/u.test(name));
    if (rawModule.startsWith('.')) {
      const dots = /^(\.+)/u.exec(rawModule)?.[1]?.length ?? 1;
      const remainder = rawModule.slice(dots);
      let baseDir = sourceDir;
      for (let step = 1; step < dots; step += 1) {
        baseDir = path.posix.dirname(baseDir);
      }
      const modPath = remainder === '' ? '' : remainder.replaceAll('.', '/');
      const fullBase = path.posix
        .normalize(path.posix.join(baseDir, modPath))
        .replace(/^\.\//u, '');
      if (modPath !== '') {
        resolved.push(fullBase);
      }
      for (const name of importedNames) {
        resolved.push(path.posix.normalize(path.posix.join(fullBase, name)).replace(/^\.\//u, ''));
      }
    } else if (rawModule.includes('.')) {
      const modPath = rawModule.replaceAll('.', '/');
      resolved.push(modPath);
      for (const name of importedNames) {
        resolved.push(`${modPath}/${name}`);
      }
    }
  }
  for (const match of content.matchAll(PY_IMPORT_PATTERN)) {
    for (const part of (match[1] ?? '').split(',')) {
      const mod =
        part
          .trim()
          .split(/\s+as\s+/u)[0]
          ?.trim() ?? '';
      if (mod.includes('.')) {
        resolved.push(mod.replaceAll('.', '/'));
      }
    }
  }
  return resolved;
}

/**
 * Counts how many other tracked files import each author-created non-test
 * module, using exact relative paths, tsconfig path aliases, and Python paths.
 */
export function countModuleReuse(
  createdFiles: ReadonlyArray<string>,
  trackedFileContents: ReadonlyMap<string, string>,
  root?: string,
  tsconfigTexts?: ReadonlyArray<string>,
): ModuleReuse[] {
  const candidates = createdFiles.filter((file) => !TEST_PATH_PATTERN.test(file));
  if (candidates.length === 0) {
    return [];
  }
  const tsRules = loadTsPathRules(tsconfigTexts ?? readWorkingTreeTsconfigs(root));
  const keyToFiles = new Map<string, string[]>();
  for (const file of candidates) {
    for (const key of moduleKeysOf(file)) {
      const list = keyToFiles.get(key) ?? [];
      list.push(file);
      keyToFiles.set(key, list);
    }
  }

  const importersByFile = new Map<string, Set<string>>();
  for (const [sourceFile, content] of trackedFileContents) {
    const sourceDir = path.posix.dirname(sourceFile);
    const resolvedKeys = new Set<string>();
    if (sourceFile.endsWith('.py')) {
      for (const key of resolvePythonImports(content, sourceDir)) {
        resolvedKeys.add(key);
      }
    } else {
      for (const match of content.matchAll(JS_IMPORT_PATTERN)) {
        const rawSpec = match[1] ?? match[2] ?? '';
        if (rawSpec === '') {
          continue;
        }
        for (const key of resolveJsSpecifier(rawSpec, sourceDir, tsRules)) {
          resolvedKeys.add(key);
        }
      }
    }
    for (const key of resolvedKeys) {
      const matchedFiles = keyToFiles.get(key);
      if (!matchedFiles) {
        continue;
      }
      for (const targetFile of matchedFiles) {
        if (targetFile === sourceFile) {
          continue;
        }
        const set = importersByFile.get(targetFile) ?? new Set<string>();
        set.add(sourceFile);
        importersByFile.set(targetFile, set);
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

/**
 * Reads tracked JS/TS/Python files and project tsconfigs from `targetRef`
 * blobs (offline, skipping secret paths) so feature-branch edits never skew
 * release-branch module reuse counts.
 */
export function readTargetRefCodeContents(
  repoRoot: string,
  targetRef: string,
  relPrefix: string,
  survivingRepoPaths: ReadonlySet<string>,
): {
  readonly contents: Map<string, string>;
  readonly missingObjects: number;
  readonly tsconfigTexts: string[];
} {
  const contents = new Map<string, string>();
  const tsconfigTexts: string[] = [];
  let missingObjects = 0;
  for (const repoPath of survivingRepoPaths) {
    if (RepoEvidencePatterns.isSecretPath(repoPath)) {
      continue;
    }
    let localPath: string | null = repoPath;
    if (relPrefix !== '') {
      localPath = repoPath.startsWith(`${relPrefix}/`)
        ? repoPath.slice(relPrefix.length + 1)
        : null;
    }
    if (localPath === null) {
      continue;
    }
    const isTsconfig = TSCONFIG_NAMES.has(localPath);
    if (!isTsconfig && !REUSE_SOURCE_EXTS.has(path.posix.extname(localPath).toLowerCase())) {
      continue;
    }
    const blob = RepoEvidenceShipped.runGitOffline(repoRoot, ['show', `${targetRef}:${repoPath}`]);
    if (!blob.ok) {
      if (RepoEvidenceShipped.isMissingObjectError(blob.stderr)) {
        missingObjects += 1;
      }
      continue;
    }
    if (isTsconfig) {
      tsconfigTexts.push(blob.stdout);
    } else {
      contents.set(localPath, blob.stdout);
    }
  }
  return { contents, missingObjects, tsconfigTexts };
}

/**
 * Replays chronological `A`/`D`/`R` history (`-z --name-status`) to determine
 * which currently surviving paths were authored (and never deleted/recreated
 * by someone else) by `authorHashes`.
 */
export function replayAuthorCreatedFiles(
  stdout: string,
  commitMarker: string,
  authorHashes: ReadonlySet<string>,
): Set<string> {
  const tracked = new Set<string>();
  const tokens = stdout.split('\u0000');
  let currentIsAuthor = false;
  for (let index = 0; index < tokens.length;) {
    const token = tokens[index] ?? '';
    if (token.startsWith(commitMarker)) {
      currentIsAuthor = authorHashes.has(token.slice(commitMarker.length).trim());
      index += 1;
      continue;
    }
    const status = token.trim();
    if (status === 'A' && index + 1 < tokens.length) {
      const file = tokens[index + 1] ?? '';
      if (currentIsAuthor && !RepoEvidencePatterns.isSecretPath(file)) {
        tracked.add(file);
      } else {
        tracked.delete(file);
      }
      index += 2;
      continue;
    }
    if (status === 'D' && index + 1 < tokens.length) {
      tracked.delete(tokens[index + 1] ?? '');
      index += 2;
      continue;
    }
    if (status.startsWith('R') && index + 2 < tokens.length) {
      const oldPath = tokens[index + 1] ?? '';
      const newPath = tokens[index + 2] ?? '';
      if (tracked.has(oldPath)) {
        tracked.delete(oldPath);
        if (!RepoEvidencePatterns.isSecretPath(newPath)) {
          tracked.add(newPath);
        }
      } else {
        tracked.delete(newPath);
      }
      index += 3;
      continue;
    }
    index += 1;
  }
  return tracked;
}
