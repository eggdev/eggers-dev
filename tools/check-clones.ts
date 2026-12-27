import { existsSync, readFileSync, writeFileSync } from 'node:fs';

import * as CheckBase from '@tools/check-base';
import ts from 'typescript';

const width = 25;
const baseline = '.clutch/clones-baseline.json';
type Counts = Record<string, number>;
type Hit = { file: string; line: number; index: number; previous: string | undefined };

/** One token signature per substantive line. Preserve literals and keywords. */
function tokenLines(source: string) {
  const scanner = ts.createScanner(
    ts.ScriptTarget.Latest,
    true,
    ts.LanguageVariant.Standard,
    source,
  );
  const starts = [0, ...Array.from(source.matchAll(/\n/gu), (match) => match.index + 1)];
  const lines = new Map<number, string[]>();
  const templates: number[] = [];
  let depth = 0;
  let line = 0;
  for (let kind = scanner.scan(); kind !== ts.SyntaxKind.EndOfFileToken; kind = scanner.scan()) {
    if (kind === ts.SyntaxKind.OpenBraceToken) {
      depth++;
    }
    if (kind === ts.SyntaxKind.TemplateHead) {
      templates.push(depth);
    }
    if (kind === ts.SyntaxKind.CloseBraceToken) {
      if (templates.at(-1) === depth) {
        kind = scanner.reScanTemplateToken(false);
        if (kind === ts.SyntaxKind.TemplateTail) {
          templates.pop();
        }
      } else {
        depth--;
      }
    }
    while ((starts[line + 1] ?? Infinity) <= scanner.getTokenPos()) {
      line++;
    }
    const tokens = lines.get(line) ?? [];
    tokens.push(kind === ts.SyntaxKind.Identifier ? '#' : scanner.getTokenText());
    lines.set(line, tokens);
  }
  return [...lines]
    .filter(([, tokens]) => tokens.some((text) => /[\w#$]/u.test(text)))
    .map(([number, tokens]) => ({ number: number + 1, signature: tokens.join('\0') }));
}

export function cloneGroups(sources: Record<string, string>) {
  const windows = new Map<string, Hit[]>();
  for (const [file, source] of Object.entries(sources)) {
    const lines = tokenLines(source);
    let previous: string | undefined;
    for (let i = 0; i <= lines.length - width; i++) {
      const key = Bun.hash(
        lines
          .slice(i, i + width)
          .map((line) => line.signature)
          .join('\n'),
      ).toString(16);
      const hits = windows.get(key) ?? [];
      const last = hits.at(-1);
      if (!last || last.file !== file || i - last.index >= width) {
        hits.push({ file, line: lines[i]?.number ?? 1, index: i, previous });
        windows.set(key, hits);
      }
      previous = key;
    }
  }
  const groups: Record<string, string[]> = {};
  for (const [key, hits] of windows) {
    if (hits.length < 2) {
      continue;
    }
    // Consecutive windows with the same occurrences describe a single clone.
    const previous = hits[0]?.previous;
    const prior = previous && windows.get(previous);
    if (
      prior &&
      prior.length === hits.length &&
      hits.every((hit, i) => hit.previous === previous && prior[i]?.index === hit.index - 1)
    ) {
      continue;
    }
    groups[key] = hits.map((hit) => `${hit.file}:${hit.line}`);
  }
  return groups;
}

function projectSources() {
  const files = Bun.spawnSync([
    'git',
    'ls-files',
    '-co',
    '--exclude-standard',
    '--',
    'apps',
    'features',
    'packages',
    'tools',
  ]);
  if (files.exitCode !== 0) {
    throw new Error(files.stderr.toString());
  }
  const all = new Set(
    files.stdout
      .toString()
      .split('\n')
      .filter((file) => /\.[cm]?[jt]sx?$/u.test(file) && existsSync(file)),
  );
  const active = new Set([...all].filter((file) => !file.startsWith('packages/design-system/')));
  const result: Record<string, string> = {};
  // Follow the product's actual design imports, skipping the unused template gallery.
  for (const file of active) {
    const source = readFileSync(file, 'utf-8');
    result[file] = source;
    for (const match of source.matchAll(/['"]@repo\/(design-system\/[\w./-]+)['"]/gu)) {
      for (const ext of ['.ts', '.tsx', '.js', '.mjs']) {
        const imported = `packages/${match[1]}${ext}`;
        if (all.has(imported)) {
          active.add(imported);
        }
      }
    }
  }
  return result;
}

export function growth(before: Counts, after: Counts) {
  return Object.keys(after).filter((key) => (after[key] ?? 0) > (before[key] ?? 0));
}

function run(update: boolean) {
  const groups = cloneGroups(projectSources());
  const counts = Object.fromEntries(
    Object.keys(groups)
      .toSorted()
      .map((key) => [key, groups[key]?.length ?? 0]),
  );
  const before: Counts = existsSync(baseline) ? JSON.parse(readFileSync(baseline, 'utf-8')) : {};
  const base = CheckBase.findBase(process.cwd(), process.env['CHECK_BASE']);
  const prior = base && Bun.spawnSync(['git', 'show', `${base}:${baseline}`]);
  if (prior && prior.exitCode === 0 && growth(JSON.parse(prior.stdout.toString()), before).length) {
    throw new Error('The clone baseline can only shrink.');
  }
  const added = growth(before, counts);
  if (added.length && (!update || existsSync(baseline) || (prior && prior.exitCode === 0))) {
    for (const key of added) {
      console.error(`New clone ${key}: ${groups[key]?.join(', ')}`);
    }
    return 1;
  }
  if (update) {
    writeFileSync(baseline, `${JSON.stringify(counts, null, 2)}\n`);
  } else if (growth(counts, before).length) {
    console.log('Clones shrank. Run bun tools/check-clones.ts --update to lower the baseline.');
  }
  console.log(`${Object.keys(counts).length} clone groups at ${width}+ lines.`);
  return 0;
}
if (import.meta.main) {
  process.exitCode = run(process.argv.includes('--update'));
}
