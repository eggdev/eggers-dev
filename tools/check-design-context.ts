import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import * as CheckKickoffSlots from '@tools/check-kickoff-slots';
import * as Findings from '@tools/findings';
import type { Finding } from '@tools/findings';
import { parse } from 'yaml';

/**
 * Validates the compiled design-context layer:
 * - docs/design/genome.md keeps its six sections in order and clears kickoff
 *   slots once KICKOFF.md is deleted.
 * - docs/design/archetypes.md lists each canonical archetype ID with a chrome budget.
 * - docs/design/taste/*.md keeps valid YAML frontmatter, unique T-NNN IDs, and
 *   Before / After / Principle sections.
 * - docs/design/specimens/*.yaml references valid springPresets and hapticCadence
 *   names from packages/design-system/ui/motion.ts and valid archetype IDs.
 * - packages/<name>/contract/presentation.ts references existing specimens and
 *   valid archetype IDs.
 */

const check = 'check-design-context';
const genomeFile = 'docs/design/genome.md';
const archetypesFile = 'docs/design/archetypes.md';
const tasteDir = 'docs/design/taste';
const specimensDir = 'docs/design/specimens';
const motionFile = 'packages/design-system/ui/motion.ts';
const presentationContractFile = 'packages/sync/contract/presentation.ts';

export const genomeSections = [
  'Visual thesis',
  'References',
  'Material and color',
  'Typography',
  'Signature moments',
  'Platform idioms',
] as const;

const fallbackArchetypes = [
  'triage-stream',
  'focus-surface',
  'live-instrument',
  'direct-canvas',
  'headerless-conversation',
  'focused-flow',
] as const;

const fallbackSprings = ['snappy', 'sheet', 'detent', 'settled', 'gestureReturn'] as const;
const fallbackHaptics = [
  'selection',
  'threshold',
  'commit',
  'destructiveWarning',
  'refusal',
] as const;

function isPlainObject(value: unknown): value is globalThis.Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isStringList(value: unknown): boolean {
  return Array.isArray(value) && value.length > 0 && value.every(isNonEmptyString);
}

function readObjectKeys(
  root: string,
  relFile: string,
  constName: string,
  fallback: ReadonlyArray<string>,
): Set<string> {
  const full = path.join(root, relFile);
  if (!existsSync(full)) {
    return new Set(fallback);
  }
  const source = readFileSync(full, 'utf-8');
  const block = new RegExp(
    String.raw`export const ${constName}\s*=\s*\{([\s\S]*?)\n\}\s+as const`,
    'u',
  ).exec(source)?.[1];
  if (!block) {
    return new Set(fallback);
  }
  const keys = new Set<string>();
  for (const match of block.matchAll(/^\s{2}([a-zA-Z]\w*):\s*\{/gmu)) {
    if (match[1]) {
      keys.add(match[1]);
    }
  }
  return keys.size > 0 ? keys : new Set(fallback);
}

function readArchetypeIds(root: string): Set<string> {
  const full = path.join(root, presentationContractFile);
  if (!existsSync(full)) {
    return new Set(fallbackArchetypes);
  }
  const source = readFileSync(full, 'utf-8');
  const block = /export const archetypeIds\s*=\s*\[([\s\S]*?)\]\s+as const/u.exec(source)?.[1];
  if (!block) {
    return new Set(fallbackArchetypes);
  }
  const ids = new Set<string>();
  for (const match of block.matchAll(/['"]([a-z0-9-]+)['"]/gu)) {
    if (match[1]) {
      ids.add(match[1]);
    }
  }
  return ids.size > 0 ? ids : new Set(fallbackArchetypes);
}

function checkGenome(root: string): Finding[] {
  const full = path.join(root, genomeFile);
  if (!existsSync(full)) {
    return [];
  }
  const text = readFileSync(full, 'utf-8');
  const headings = text
    .split(/\r?\n/u)
    .filter((line) => line.startsWith('## '))
    .map((line) => line.slice(3).trim());
  const findings: Finding[] = [];
  const positions: number[] = [];
  for (const section of genomeSections) {
    const index = headings.findIndex((heading) => heading.startsWith(section));
    if (index === -1) {
      findings.push({
        id: `${check}/genome-missing-section`,
        file: genomeFile,
        problem: `Missing "## ${section}" section.`,
        fix: `Add "## ${section}" in order: ${genomeSections.join(', ')}.`,
      });
    } else {
      positions.push(index);
    }
  }
  if (positions.some((index, at) => at > 0 && index < (positions[at - 1] ?? 0))) {
    findings.push({
      id: `${check}/genome-section-order`,
      file: genomeFile,
      problem: 'Genome sections are out of order.',
      fix: `Order the sections as: ${genomeSections.join(', ')}.`,
    });
  }
  if (!existsSync(path.join(root, 'KICKOFF.md'))) {
    for (const slot of CheckKickoffSlots.findSlots(genomeFile, text)) {
      findings.push({
        id: `${check}/genome-kickoff-slot`,
        file: genomeFile,
        line: slot.line,
        problem: 'Open kickoff slot remains after kickoff finished.',
        fix: 'Replace the slot with this product’s own direction.',
      });
    }
  }
  return findings;
}

function checkArchetypes(root: string, archetypeIds: ReadonlySet<string>): Finding[] {
  const full = path.join(root, archetypesFile);
  if (!existsSync(full)) {
    return [];
  }
  const text = readFileSync(full, 'utf-8');
  const findings: Finding[] = [];
  for (const id of archetypeIds) {
    const row = text
      .split(/\r?\n/u)
      .find((line) => line.includes(`\`${id}\``) && line.startsWith('|'));
    if (!row) {
      findings.push({
        id: `${check}/archetype-missing`,
        file: archetypesFile,
        problem: `Canonical archetype \`${id}\` is not documented.`,
        fix: `Add a row for \`${id}\` with a desktop and mobile chrome budget.`,
      });
    } else if (!/\d+%\s*\/\s*\d+%/u.test(row)) {
      findings.push({
        id: `${check}/archetype-missing-budget`,
        file: archetypesFile,
        problem: `Archetype \`${id}\` is missing a desktop / mobile chrome budget.`,
        fix: 'Add a chrome budget formatted like `22% / 18%`.',
      });
    }
  }
  return findings;
}

function checkTasteLedger(root: string): Finding[] {
  const fullDir = path.join(root, tasteDir);
  if (!existsSync(fullDir)) {
    return [];
  }
  const findings: Finding[] = [];
  const seenIds = new Map<string, string>();
  for (const file of readdirSync(fullDir)
    .filter((name) => name.endsWith('.md') && name !== 'README.md')
    .toSorted()) {
    const rel = `${tasteDir}/${file}`;
    const source = readFileSync(path.join(fullDir, file), 'utf-8');
    const match = /^---\r?\n([\s\S]*?)\r?\n---/u.exec(source);
    if (!match?.[1]) {
      findings.push({
        id: `${check}/taste-invalid-frontmatter`,
        file: rel,
        problem: 'Taste entry is missing YAML frontmatter.',
        fix: 'Add frontmatter with id, title, surfaces, archetypes, platforms, status, source, and date.',
      });
      continue;
    }
    let parsed: unknown;
    try {
      parsed = parse(match[1]);
    } catch {
      findings.push({
        id: `${check}/taste-invalid-frontmatter`,
        file: rel,
        problem: 'Taste entry frontmatter is invalid YAML.',
        fix: 'Fix the YAML syntax in the frontmatter block.',
      });
      continue;
    }
    if (!isPlainObject(parsed)) {
      findings.push({
        id: `${check}/taste-invalid-frontmatter`,
        file: rel,
        problem: 'Taste entry frontmatter must be a mapping.',
        fix: 'Provide key-value fields in the frontmatter block.',
      });
      continue;
    }
    const { id, status } = parsed;
    if (typeof id !== 'string' || !/^T-\d{3}$/u.test(id)) {
      findings.push({
        id: `${check}/taste-invalid-id`,
        file: rel,
        problem: `Taste entry id \`${String(id)}\` must match \`T-NNN\`.`,
        fix: 'Set `id` to a unique value such as `T-001`.',
      });
    } else if (seenIds.has(id)) {
      findings.push({
        id: `${check}/taste-duplicate-id`,
        file: rel,
        problem: `Duplicate taste entry id \`${id}\` (also in ${seenIds.get(id)}).`,
        fix: 'Assign the next unused `T-NNN` identifier.',
      });
    } else {
      seenIds.set(id, rel);
    }
    if (status !== 'active' && status !== 'superseded') {
      findings.push({
        id: `${check}/taste-invalid-status`,
        file: rel,
        problem: `Taste entry status \`${String(status)}\` must be \`active\` or \`superseded\`.`,
        fix: 'Set `status: active` or `status: superseded`.',
      });
    }
    if (
      !isNonEmptyString(parsed['title']) ||
      !isStringList(parsed['surfaces']) ||
      !isStringList(parsed['platforms'])
    ) {
      findings.push({
        id: `${check}/taste-missing-fields`,
        file: rel,
        problem: 'Taste entry requires non-empty `title`, `surfaces`, and `platforms`.',
        fix: 'Fill all required fields described in docs/design/taste/README.md.',
      });
    }
    const body = source.slice(match[0].length);
    for (const heading of ['Before', 'After', 'Principle']) {
      if (!new RegExp(String.raw`^## ${heading}\b`, 'mu').test(body)) {
        findings.push({
          id: `${check}/taste-missing-section`,
          file: rel,
          problem: `Missing "## ${heading}" section.`,
          fix: `Add "## ${heading}" to document the taste decision.`,
        });
      }
    }
  }
  return findings;
}

function validateSpecimenFields(
  rel: string,
  parsed: globalThis.Record<string, unknown>,
  archetypeIds: ReadonlySet<string>,
  springs: ReadonlySet<string>,
  haptics: ReadonlySet<string>,
): Finding[] {
  const findings: Finding[] = [];
  if (!isNonEmptyString(parsed['title']) || !isStringList(parsed['surfaces'])) {
    findings.push({
      id: `${check}/specimen-missing-fields`,
      file: rel,
      problem: 'Feel specimen requires non-empty `title` and `surfaces`.',
      fix: 'Fill `title` and `surfaces` in the specimen YAML.',
    });
  }
  const { archetypes: arches, haptics: rawHaptics, gesture } = parsed;
  if (
    !Array.isArray(arches) ||
    arches.length === 0 ||
    arches.some((item) => !archetypeIds.has(String(item)))
  ) {
    findings.push({
      id: `${check}/specimen-invalid-archetype`,
      file: rel,
      problem: 'Feel specimen lists an unknown or empty `archetypes` value.',
      fix: `Use only canonical archetype IDs: ${[...archetypeIds].join(', ')}.`,
    });
  }
  for (const key of ['spring', 'returnSpring']) {
    const value = parsed[key];
    if (value === undefined && key === 'returnSpring') {
      continue;
    }
    if (!isNonEmptyString(value) || !springs.has(value)) {
      findings.push({
        id: `${check}/specimen-unknown-spring`,
        file: rel,
        problem: `Feel specimen \`${key}\` value \`${String(value)}\` is not a springPreset.`,
        fix: `Use one of: ${[...springs].join(', ')}.`,
      });
    }
  }
  if (
    !isPlainObject(rawHaptics) ||
    Object.values(rawHaptics).some((cue) => !haptics.has(String(cue)))
  ) {
    findings.push({
      id: `${check}/specimen-unknown-haptic`,
      file: rel,
      problem: 'Feel specimen `haptics` references an unknown cue.',
      fix: `Use only hapticCadence keys: ${[...haptics].join(', ')}.`,
    });
  }
  if (!isPlainObject(gesture) || typeof gesture['interruptible'] !== 'boolean') {
    findings.push({
      id: `${check}/specimen-missing-interruptible`,
      file: rel,
      problem: 'Feel specimen `gesture.interruptible` must be a boolean.',
      fix: 'Set `gesture.interruptible: true` or `false`.',
    });
  }
  return findings;
}

function checkSpecimens(
  root: string,
  archetypeIds: ReadonlySet<string>,
  springs: ReadonlySet<string>,
  haptics: ReadonlySet<string>,
): { findings: Finding[]; ids: Set<string> } {
  const fullDir = path.join(root, specimensDir);
  const findings: Finding[] = [];
  const ids = new Set<string>();
  if (!existsSync(fullDir)) {
    return { findings, ids };
  }
  for (const file of readdirSync(fullDir)
    .filter((name) => name.endsWith('.yaml') || name.endsWith('.yml'))
    .toSorted()) {
    const rel = `${specimensDir}/${file}`;
    let parsed: unknown;
    try {
      parsed = parse(readFileSync(path.join(fullDir, file), 'utf-8'));
    } catch {
      findings.push({
        id: `${check}/specimen-invalid-yaml`,
        file: rel,
        problem: 'Feel specimen is not valid YAML.',
        fix: 'Fix YAML syntax using docs/design/specimens/README.md.',
      });
      continue;
    }
    if (!isPlainObject(parsed)) {
      findings.push({
        id: `${check}/specimen-invalid-yaml`,
        file: rel,
        problem: 'Feel specimen must be a YAML mapping.',
        fix: 'Provide the specimen fields from docs/design/specimens/README.md.',
      });
      continue;
    }
    const { id } = parsed;
    if (!isNonEmptyString(id)) {
      findings.push({
        id: `${check}/specimen-missing-id`,
        file: rel,
        problem: 'Feel specimen is missing `id`.',
        fix: 'Set `id` to match the filename without extension.',
      });
    } else if (ids.has(id)) {
      findings.push({
        id: `${check}/specimen-duplicate-id`,
        file: rel,
        problem: `Duplicate specimen id \`${id}\`.`,
        fix: 'Give each specimen a unique id.',
      });
    } else {
      ids.add(id);
    }
    findings.push(...validateSpecimenFields(rel, parsed, archetypeIds, springs, haptics));
  }
  return { findings, ids };
}

function checkPresentations(
  root: string,
  archetypeIds: ReadonlySet<string>,
  specimenIds: ReadonlySet<string>,
): Finding[] {
  const packagesDir = path.join(root, 'packages');
  if (!existsSync(packagesDir)) {
    return [];
  }
  const findings: Finding[] = [];
  for (const entry of readdirSync(packagesDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name === 'sync') {
      continue;
    }
    const rel = `packages/${entry.name}/contract/presentation.ts`;
    const full = path.join(root, rel);
    if (!existsSync(full)) {
      continue;
    }
    const source = readFileSync(full, 'utf-8');
    const foundArchetypes = [...source.matchAll(/\barchetype\s*:\s*['"]([^'"]+)['"]/gu)].map(
      (match) => match[1] ?? '',
    );
    const archetypes = foundArchetypes.length > 0 ? foundArchetypes : ['(missing)'];
    for (const archetype of archetypes) {
      if (!archetypeIds.has(archetype)) {
        findings.push({
          id: `${check}/presentation-invalid-archetype`,
          file: rel,
          problem: `Presentation references unknown archetype \`${archetype}\`.`,
          fix: `Use one of: ${[...archetypeIds].join(', ')}.`,
        });
      }
    }
    for (const match of source.matchAll(/\bspecimen\s*:\s*['"]([^'"]+)['"]/gu)) {
      const specimen = match[1];
      if (specimen && specimenIds.size > 0 && !specimenIds.has(specimen)) {
        findings.push({
          id: `${check}/presentation-unknown-specimen`,
          file: rel,
          problem: `Presentation references missing feel specimen \`${specimen}\`.`,
          fix: `Add ${specimensDir}/${specimen}.yaml or reference an existing specimen.`,
        });
      }
    }
  }
  return findings;
}

/** Checks genome, archetypes, taste ledger, feel specimens, and presentation references. */
export function checkDesignContext(root: string): Finding[] {
  const archetypeIds = readArchetypeIds(root);
  const springs = readObjectKeys(root, motionFile, 'springPresets', fallbackSprings);
  const haptics = readObjectKeys(root, motionFile, 'hapticCadence', fallbackHaptics);
  const specimens = checkSpecimens(root, archetypeIds, springs, haptics);
  return [
    ...checkGenome(root),
    ...checkArchetypes(root, archetypeIds),
    ...checkTasteLedger(root),
    ...specimens.findings,
    ...checkPresentations(root, archetypeIds, specimens.ids),
  ];
}

if (import.meta.main) {
  const root = process.cwd();
  const findings = checkDesignContext(root);
  if (findings.length > 0) {
    console.error(
      [
        `Design context check failed (${findings.length}).`,
        'See docs/design/genome.md, docs/design/archetypes.md, docs/design/taste/README.md, and docs/design/specimens/README.md.',
        '',
        ...findings.map(Findings.formatFinding),
      ].join('\n'),
    );
    process.exitCode = 1;
  } else {
    console.log(
      'Genome, archetypes, taste ledger, feel specimens, and presentation contracts pass.',
    );
  }
}
