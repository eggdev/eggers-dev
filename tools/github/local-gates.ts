import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import * as CheckProposals from '@tools/check-proposals';
import type { Proposal } from '@tools/check-proposals';
import * as ProposalsGate from '@tools/github/proposals-gate';
import * as ScreensGate from '@tools/github/screens-gate';
import type { Run } from '@tools/github/stack';
import * as SelectorDrift from '@tools/journeys/selector-drift';

/**
 * Runs local pre-flight checks inside `bun run pr open` before `git push`:
 * - Direction (`proposals-gate`) and screenshot evidence (`screens-gate`)
 *   against the configured mode in `clutch.yaml`.
 * - Dropped entries in `LemmaScript-files.txt`, which require an explicit
 *   owner-decision note in the PR body.
 * - A notice listing changed guardrail files so weakened rules are explained.
 * - A warning listing unchanged journey selectors that match removed UI labels.
 */

const proofListFile = 'LemmaScript-files.txt';
const guardrailListFile = 'tools/guardrail-files.json';

/** Strip HTML comments so template placeholder text never satisfies a check. */
const stripComments = (body: string) => body.replaceAll(/<!--[\s\S]*?-->/gu, '');

function listedToken(line: string): string {
  return line.trim().split(/\s+/u)[0] ?? '';
}

/** Files dropped from `LemmaScript-files.txt` between `origin/<base>` and `HEAD`. */
export function droppedProofFiles(unifiedDiff: string): string[] {
  const removed: string[] = [];
  const added = new Set<string>();
  for (const line of unifiedDiff.split('\n')) {
    if (line.startsWith('---') || line.startsWith('+++')) {
      continue;
    }
    if (line.startsWith('-')) {
      const token = listedToken(line.slice(1));
      if (token) {
        removed.push(token);
      }
    } else if (line.startsWith('+')) {
      const token = listedToken(line.slice(1));
      if (token) {
        added.add(token);
      }
    }
  }
  return [...new Set(removed.filter((token) => !added.has(token)))];
}

async function gitShow(run: Run, ref: string, file: string): Promise<string | undefined> {
  const result = await run(['git', 'show', `${ref}:${file}`]);
  return result.ok ? result.out : undefined;
}

async function readProposal(
  run: Run,
  ref: string,
  file: string,
): Promise<Proposal | string | undefined> {
  const text = await gitShow(run, ref, file);
  return text === undefined ? undefined : CheckProposals.parseProposal(file, text);
}

function changedGuardrails(root: string, files: ReadonlyArray<string>): string[] {
  const configPath = path.join(root, guardrailListFile);
  if (!existsSync(configPath)) {
    return [];
  }
  const {
    patterns = [],
  }: {
    patterns?: string[];
  } = JSON.parse(readFileSync(configPath, 'utf-8'));
  const globs = patterns.map((pattern) => new Bun.Glob(pattern));
  return files.filter((file) => globs.some((glob) => glob.match(file)));
}

async function checkVisibleGates(
  run: Run,
  options: {
    base: string;
    body: string;
    changed: ReadonlyArray<string>;
    visible: ReadonlyArray<string>;
    screensSettings: ReturnType<typeof ScreensGate.screensConfig>;
    proposalsGate: ReturnType<typeof ProposalsGate.proposalsConfig>['gate'];
  },
): Promise<void> {
  const direction = ProposalsGate.readDirection(options.body);
  const cited = direction.proposal?.file;
  const changesRecord = cited !== undefined && options.changed.includes(cited);
  let baseRecord: Proposal | string | undefined;
  let headRecord: Proposal | string | undefined;
  if (cited !== undefined && options.proposalsGate !== 'off') {
    baseRecord = await readProposal(run, `origin/${options.base}`, cited);
    headRecord = changesRecord ? await readProposal(run, 'HEAD', cited) : baseRecord;
  }
  const proposals = ProposalsGate.proposalsDecision(options.proposalsGate, {
    number: 'local',
    body: options.body,
    visible: [...options.visible],
    changesRecord,
    ...(baseRecord === undefined ? {} : { base: baseRecord }),
    ...(headRecord === undefined ? {} : { head: headRecord }),
  });
  if (proposals.refuse) {
    throw new Error(proposals.refuse);
  }
  if (proposals.notice) {
    console.log(proposals.notice);
  }

  const headSha = await run(['git', 'rev-parse', 'HEAD']);
  const head = headSha.ok ? headSha.out.trim() : '';
  if (head) {
    const screens = ScreensGate.screensDecision(options.screensSettings.gate, {
      number: 'local',
      head,
      body: options.body,
      visible: [...options.visible],
    });
    if (screens.refuse) {
      throw new Error(screens.refuse);
    }
    if (screens.notice) {
      console.log(screens.notice);
    }
  }
}

async function checkProofListGate(
  run: Run,
  base: string,
  body: string,
  changed: ReadonlyArray<string>,
): Promise<void> {
  if (!changed.includes(proofListFile)) {
    return;
  }
  const proofDiff = await run([
    'git',
    'diff',
    '--unified=0',
    `origin/${base}...HEAD`,
    '--',
    proofListFile,
  ]);
  const dropped = proofDiff.ok ? droppedProofFiles(proofDiff.out) : [];
  if (dropped.length > 0 && !/LemmaScript-files\.txt|\bowner\b/iu.test(stripComments(body))) {
    throw new Error(
      `This change drops ${dropped.join(', ')} from ${proofListFile}. Explain the owner's decision in the PR body (mention LemmaScript-files.txt or owner). See docs/contributing/review.md#always-flag.`,
    );
  }
}

export async function checkLocalPrGates(
  run: Run,
  root: string,
  options: { base: string; bodyFile: string },
): Promise<void> {
  const bodyPath = path.resolve(root, options.bodyFile);
  if (!existsSync(bodyPath)) {
    return;
  }
  const diff = await run([
    'git',
    'diff',
    '--name-only',
    '--no-renames',
    `origin/${options.base}...HEAD`,
  ]);
  const changed = diff.ok ? diff.out.split('\n').filter(Boolean) : [];
  if (changed.length === 0) {
    return;
  }
  const body = readFileSync(bodyPath, 'utf-8');
  const yamlPath = path.join(root, 'clutch.yaml');
  const yaml = existsSync(yamlPath) ? readFileSync(yamlPath, 'utf-8') : '';
  const screensSettings = ScreensGate.screensConfig(yaml);
  const proposalsGate = ProposalsGate.proposalsConfig(yaml).gate;
  const visible = ScreensGate.visibleFiles(changed, screensSettings);

  if (visible.length > 0) {
    await checkVisibleGates(run, {
      base: options.base,
      body,
      changed,
      visible,
      screensSettings,
      proposalsGate,
    });
  }

  await checkProofListGate(run, options.base, body, changed);

  const guardrails = changedGuardrails(root, changed);
  if (guardrails.length > 0) {
    const shown = guardrails.slice(0, 5).join(', ');
    const more = guardrails.length > 5 ? ` (+${guardrails.length - 5} more)` : '';
    console.log(
      `Guardrail files changed (${guardrails.length}): ${shown}${more}. Give a reason in the PR body for any weakened rule (docs/contributing/review.md#weaker-checks).`,
    );
  }

  const drift = SelectorDrift.findSelectorDrift(root, `origin/${options.base}`);
  if (drift.length > 0) {
    console.log(
      `Warning: ${drift.length} unchanged journey selector(s) match removed UI labels:\n${drift
        .slice(0, 10)
        .map((hit) => `  ${hit.file}:${hit.line}: "${hit.label}" (removed from ${hit.removedFrom})`)
        .join('\n')}`,
    );
  }
}
