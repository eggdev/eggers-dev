import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

/*
 * Accurate local module-reuse counter for `tools/repo-evidence-git.ts`.
 * Resolves JS/TS relative imports (including explicit and implicit directory
 * index modules), TypeScript `tsconfig` path aliases, and Python relative and
 * package-qualified imports without matching ambiguous bare package names.
 */

export type ModuleReuse = {
  readonly file: string;
  readonly importers: number;
};

type TsPathRule = {
  readonly prefix: string;
  readonly suffix: string;
  readonly targets: ReadonlyArray<{ readonly prefix: string; readonly suffix: string }>;
};

const TEST_PATH_PATTERN = /(?:^|\/)(?:__tests__|tests?|spec)\/|\.(?:test|spec)\.[^.]+$/iu;
const JS_IMPORT_PATTERN =
  /\b(?:import|export)\b[^'"\n]*['"]([^'"]+)['"]|\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/gu;
const PY_FROM_PATTERN = /^\s*from\s+(\.+[\w.]*|[\w.]+)\s+import\s+([^\n#]+)/gmu;
const PY_IMPORT_PATTERN = /^\s*import\s+([\w.,\s]+)/gmu;

function stripJsonComments(text: string): string {
  return text.replaceAll(/\/\*[\s\S]*?\*\/|(?<![:\\])\/\/[^\n]*/gu, '');
}

function splitWildcard(pattern: string): { readonly prefix: string; readonly suffix: string } {
  const star = pattern.indexOf('*');
  if (star === -1) {
    return { prefix: pattern, suffix: '' };
  }
  return { prefix: pattern.slice(0, star), suffix: pattern.slice(star + 1) };
}

function loadTsPathRules(root: string): Array<TsPathRule> {
  const rules: Array<TsPathRule> = [];
  for (const name of ['tsconfig.json', 'tsconfig.base.json']) {
    const file = path.join(root, name);
    if (!existsSync(file)) {
      continue;
    }
    try {
      const parsed = JSON.parse(stripJsonComments(readFileSync(file, 'utf-8'))) as {
        compilerOptions?: { baseUrl?: string; paths?: Record<string, Array<string>> };
      };
      const paths = parsed.compilerOptions?.paths;
      if (!paths) {
        continue;
      }
      const baseUrl = (parsed.compilerOptions?.baseUrl ?? '.').replace(/^\.\//u, '');
      for (const [alias, targets] of Object.entries(paths)) {
        if (!Array.isArray(targets)) {
          continue;
        }
        const key = splitWildcard(alias);
        const mapped = targets.map((target) => {
          const joined = path.posix.normalize(path.posix.join(baseUrl, target));
          return splitWildcard(joined.replace(/^\.\//u, ''));
        });
        rules.push({ prefix: key.prefix, suffix: key.suffix, targets: mapped });
      }
    } catch {
      // Malformed tsconfig should never crash evidence indexing.
    }
  }
  return rules;
}

function moduleKeysOf(relPath: string): Array<string> {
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
): Array<string> {
  const clean = spec.replace(/[?#].*$/u, '');
  if (clean.startsWith('.')) {
    const joined = path.posix.normalize(path.posix.join(sourceDir, clean));
    const stripped = joined.replace(/^\.\//u, '').replace(/\.[^/.]+$/u, '');
    return [stripped];
  }
  const results: Array<string> = [];
  for (const rule of tsRules) {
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

function resolvePythonImports(content: string, sourceDir: string): Array<string> {
  const resolved: Array<string> = [];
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
): Array<ModuleReuse> {
  const candidates = createdFiles.filter((file) => !TEST_PATH_PATTERN.test(file));
  if (candidates.length === 0) {
    return [];
  }
  const tsRules = root ? loadTsPathRules(root) : [];
  const keyToFiles = new Map<string, Array<string>>();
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
