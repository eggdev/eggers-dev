import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import * as CheckBase from '@tools/check-base';
import * as CheckCopy from '@tools/check-copy';
import * as CheckDecisions from '@tools/check-decisions';
import * as CheckDocsFileRefs from '@tools/check-docs-file-refs';
import * as CheckDocsTemporal from '@tools/check-docs-temporal';
import * as CheckFileSize from '@tools/check-file-size';
import * as CheckSentences from '@tools/check-sentences';
import * as CheckSuppressions from '@tools/check-suppressions';
import * as CheckTerms from '@tools/check-terms';
import * as CheckTransactionSafe from '@tools/check-transaction-safe';
import * as CheckWorkflows from '@tools/check-workflows';
import * as Findings from '@tools/findings';
import * as CheckManifests from '@tools/lint/check-manifests';

/**
 * Runs applicable single-file repository checks on the given paths in one
 * process. Used by the `after-edit` hook and `bun run check:files` so any
 * agent harness gets fast edit-time feedback.
 */
const suppressionGlobs = [
  '{apps,features,packages,tools}/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs,css}',
  '*.{ts,mts,js,mjs,cjs,css}',
  '{apps,features,packages,tools,.agents,.github}/**/*.{py,sh,yml,yaml}',
].map((pattern) => new Bun.Glob(pattern));

const workflowPattern = /^\.github\/workflows\/[^/]+\.ya?ml$/u;
const manifestGlob = new Bun.Glob('{package.json,*/package.json,*/*/package.json}');
const docGlobs = ['docs/**/*.md', 'AGENTS.md', '**/AGENTS.md', 'README.md', '**/README.md'].map(
  (pattern) => new Bun.Glob(pattern),
);

function normalizeFiles(root: string, files: ReadonlyArray<string>): string[] {
  const unique = new Set<string>();
  for (const raw of files) {
    const relative = path.isAbsolute(raw) ? path.relative(root, raw) : raw;
    const normalized = path.posix.normalize(relative.split(path.sep).join('/'));
    if (
      normalized &&
      !normalized.startsWith('../') &&
      !normalized.split('/').includes('node_modules') &&
      existsSync(path.join(root, normalized))
    ) {
      unique.add(normalized);
    }
  }
  return [...unique].toSorted();
}

function checkSuppressionsForFiles(root: string, files: ReadonlyArray<string>): string[] {
  const problems: string[] = [];
  for (const file of files) {
    if (!suppressionGlobs.some((glob) => glob.match(file))) {
      continue;
    }
    const content = readFileSync(path.join(root, file), 'utf-8');
    for (const match of CheckSuppressions.findSuppressions(file, content)) {
      problems.push(`${match.file}:${match.line} (${match.label}): ${match.fix}`);
    }
  }
  return problems;
}

async function checkDocsForFiles(root: string, files: ReadonlyArray<string>): Promise<string[]> {
  const docs = files.filter((file) => docGlobs.some((glob) => glob.match(file)));
  if (docs.length === 0) {
    return [];
  }
  const problems = [...(await CheckDocsFileRefs.checkDocsFileRefsForFiles(root, docs))];
  const glossaryPath = path.join(root, CheckTerms.glossary);
  const terms = existsSync(glossaryPath)
    ? CheckTerms.parseTerms(readFileSync(glossaryPath, 'utf-8'))
    : [];
  for (const file of docs) {
    const content = readFileSync(path.join(root, file), 'utf-8');
    for (const match of CheckDocsTemporal.findPhrases(file, content)) {
      problems.push(
        `${match.file}:${match.line}:${match.column} (${match.label}): avoid temporal wording "${match.text}".`,
      );
    }
    for (const match of CheckTerms.findTerms(file, content, terms)) {
      problems.push(
        `${match.file}:${match.line}:${match.column}: rejected word \`${match.word}\`. Use: ${match.instead}`,
      );
    }
    problems.push(...CheckSentences.findLongSentences(file, content));
  }
  if (docs.some((file) => file.startsWith('docs/contributing/decisions/'))) {
    problems.push(...(await CheckDecisions.checkDecisions(root)));
  }
  return problems;
}

function checkWorkflowsForFiles(root: string, files: ReadonlyArray<string>): string[] {
  const problems: string[] = [];
  for (const file of files) {
    if (workflowPattern.test(file)) {
      problems.push(
        ...CheckWorkflows.findWorkflowErrors(file, readFileSync(path.join(root, file), 'utf-8')),
      );
    }
  }
  return problems;
}

export async function checkFiles(root: string, files: ReadonlyArray<string>): Promise<string[]> {
  const existing = normalizeFiles(root, files);
  if (existing.length === 0) {
    return [];
  }
  const [sizeFindings, copyFindings, transactionSafe, docs, manifests] = await Promise.all([
    CheckFileSize.checkFileSizeForFiles(root, existing),
    CheckCopy.checkCopyForFiles(root, existing),
    CheckTransactionSafe.checkTransactionSafeForFiles(root, existing),
    checkDocsForFiles(root, existing),
    existing.some((file) => manifestGlob.match(file)) ? CheckManifests.checkManifests(root) : [],
  ]);
  return [
    ...sizeFindings.map(Findings.formatFinding),
    ...checkSuppressionsForFiles(root, existing),
    ...copyFindings.map(Findings.formatFinding),
    ...transactionSafe,
    ...docs,
    ...checkWorkflowsForFiles(root, existing),
    ...manifests,
  ];
}

function changedFromGit(root: string): string[] {
  const base = CheckBase.findBase(root);
  if (base) {
    return CheckBase.changedFiles(root, base) ?? [];
  }
  const status = Bun.spawnSync(['git', '-C', root, 'status', '--porcelain']);
  if (status.exitCode !== 0) {
    return [];
  }
  return status.stdout
    .toString()
    .split('\n')
    .filter(Boolean)
    .map((line) => line.slice(3).split(' -> ').at(-1) ?? '');
}

if (import.meta.main) {
  const root = process.cwd();
  const args = process.argv.slice(2);
  const targets = args.includes('--changed') ? changedFromGit(root) : args;
  const problems = await checkFiles(root, targets);
  if (problems.length > 0) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
}
