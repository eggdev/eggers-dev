import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import * as CheckBase from '@tools/check-base';

/**
 * Flags removed UI copy strings in changed source files that still appear
 * verbatim in unchanged web Playwright or iOS Maestro journeys. Catches
 * broken journey selectors locally before a slow browser or device run.
 */
const uiSourceGlobs = [
  'apps/{web,native}/src/**/*.{ts,tsx}',
  'features/*/{web,native}/**/*.{ts,tsx}',
  'packages/*/ui/**/*.{ts,tsx}',
  'packages/*/contract/locales.ts',
].map((pattern) => new Bun.Glob(pattern));
const testFile = /\.(?:test|spec|pw|journey)\.[cm]?[jt]sx?$/u;
const stringLiteral = /(?<!\\)(['"`])((?:\\.|(?!\1)[^\\\n]){3,80})\1/gu;
const cssLike =
  /(?:^|\s)(?:flex|grid|gap-|p[xytrbl]?-|m[xytrbl]?-|text-(?:xs|sm|base|lg|xl|foreground|muted|primary)|bg-|border-|rounded-|h-|w-|items-|justify-|min-|max-)/u;

export type DriftHit = {
  file: string;
  line: number;
  removedFrom: string;
  label: string;
};

function isHumanLabel(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length < 3 || trimmed.length > 80) {
    return false;
  }
  if (!/[A-Za-z]/u.test(trimmed)) {
    return false;
  }
  if (
    trimmed.includes('/') ||
    trimmed.includes('${') ||
    trimmed.startsWith('--') ||
    trimmed.startsWith('#') ||
    /^https?:/iu.test(trimmed) ||
    cssLike.test(trimmed)
  ) {
    return false;
  }
  return true;
}

export function extractRemovedLabels(unifiedDiff: string, currentFileContent: string): string[] {
  const removed = new Set<string>();
  for (const line of unifiedDiff.split('\n')) {
    if (!line.startsWith('-') || line.startsWith('---')) {
      continue;
    }
    const text = line.slice(1);
    for (const match of text.matchAll(stringLiteral)) {
      const candidate = match[2];
      if (!candidate) {
        continue;
      }
      if (isHumanLabel(candidate) && !currentFileContent.includes(candidate)) {
        removed.add(candidate);
      }
    }
  }
  return [...removed].toSorted();
}

function escapeRegExp(value: string): string {
  return value.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`);
}

export function findJourneyLabelMatches(
  journeyFile: string,
  content: string,
  labels: ReadonlyArray<string>,
): { file: string; line: number; label: string }[] {
  if (labels.length === 0) {
    return [];
  }
  const isMaestro = journeyFile.endsWith('.maestro.yaml');
  const lines = content.split('\n');
  const hits: { file: string; line: number; label: string }[] = [];
  for (const label of labels) {
    const escaped = escapeRegExp(label);
    const pattern = isMaestro
      ? new RegExp(
          `(?:tapOn|assertVisible|assertNotVisible|text):\\s*['"]?${escaped}['"]?\\s*$`,
          'u',
        )
      : new RegExp(
          `(?:getByRole\\([^)]*name:\\s*|getByLabel\\(\\s*|getByText\\(\\s*|getByPlaceholder\\(\\s*)['"]${escaped}['"]`,
          'u',
        );
    for (const [index, line] of lines.entries()) {
      if (pattern.test(line)) {
        hits.push({ file: journeyFile, line: index + 1, label });
      }
    }
  }
  return hits;
}

function isUiSource(file: string): boolean {
  return !testFile.test(file) && uiSourceGlobs.some((glob) => glob.match(file));
}

export function findSelectorDrift(root: string, base: string): DriftHit[] {
  const diffList = Bun.spawnSync(['git', '-C', root, 'diff', '--name-only', '--no-renames', base]);
  if (diffList.exitCode !== 0) {
    return [];
  }
  const changed = new Set(diffList.stdout.toString().split('\n').filter(Boolean));
  const removedByLabel = new Map<string, string>();
  for (const file of [...changed].filter(isUiSource)) {
    const full = path.join(root, file);
    if (!existsSync(full)) {
      continue;
    }
    const patch = Bun.spawnSync(['git', '-C', root, 'diff', '--unified=0', base, '--', file]);
    if (patch.exitCode !== 0) {
      continue;
    }
    const current = readFileSync(full, 'utf-8');
    for (const label of extractRemovedLabels(patch.stdout.toString(), current)) {
      if (!removedByLabel.has(label)) {
        removedByLabel.set(label, file);
      }
    }
  }
  if (removedByLabel.size === 0) {
    return [];
  }
  const labels = [...removedByLabel.keys()];
  const hits: DriftHit[] = [];
  for (const pattern of [
    'features/*/journeys/*.pw.ts',
    'features/*/journeys/*.journey.ts',
    'features/*/journeys/*.maestro.yaml',
  ]) {
    for (const journey of new Bun.Glob(pattern).scanSync({ cwd: root })) {
      if (changed.has(journey)) {
        continue;
      }
      const content = readFileSync(path.join(root, journey), 'utf-8');
      for (const hit of findJourneyLabelMatches(journey, content, labels)) {
        hits.push({
          ...hit,
          removedFrom: removedByLabel.get(hit.label) ?? '',
        });
      }
    }
  }
  return hits.toSorted(
    (a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.label.localeCompare(b.label),
  );
}

if (import.meta.main) {
  const root = process.cwd();
  const base = CheckBase.findBase(root, process.env['CHECK_BASE']);
  if (!base) {
    console.log('selector-drift: no base commit found.');
    process.exit(0);
  }
  const hits = findSelectorDrift(root, base);
  if (hits.length > 0) {
    console.error(
      hits
        .map(
          (hit) =>
            `${hit.file}:${hit.line}: references removed UI label "${hit.label}" from ${hit.removedFrom}`,
        )
        .join('\n'),
    );
    process.exit(1);
  }
  console.log('No unchanged journey references a removed UI label.');
}
