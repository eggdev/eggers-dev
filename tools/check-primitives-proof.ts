import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import * as Journeys from '@tools/journeys/journeys';
import type { Journey } from '@tools/journeys/journeys';
import * as ProductionProof from '@tools/journeys/production-proof';
import * as ImportPolicyMjs from '@tools/lint/import-policy.mjs';
import * as Values from '@tools/values';

/**
 * Mechanically verifies that all 4/4 hard invariants in
 * `docs/contributing/architecture/primitives.yaml` point to real, retained,
 * executable proof journeys (and, when `--require-passed-measures` is passed or
 * measures exist in CI, that every invariant journey actually executed and
 * passed across all recorded devices).
 */
export const requiredInvariantIds = [
  'one-copy',
  'private-stays-private',
  'only-the-owner-writes',
  'nothing-invented',
] as const;

type InvariantEntry = {
  readonly id?: string;
  readonly summary?: string;
  readonly journey?: string;
  readonly docs?: ReadonlyArray<string>;
};

type RegistryShape = {
  readonly invariants?: ReadonlyArray<InvariantEntry>;
};

export type PrimitivesProofOptions = {
  readonly requirePassedMeasures?: boolean;
  readonly requireProductionMeasures?: boolean;
};

function hasExecutableProof(source: string, file: string): boolean {
  if (file.endsWith('.journey.ts')) {
    return /\bjourney\s*\(/u.test(source);
  }
  return /\btest\s*\(/u.test(source) && /\bexpect\s*\(/u.test(source);
}

function checkMeasureRun(relMeasure: string, id: string, rawRun: unknown): string | null {
  const run = Values.fields(rawRun);
  const device = typeof run['device'] === 'string' ? run['device'] : 'unknown-device';
  const attempts = Array.isArray(run['attempts']) ? run['attempts'] : [];
  const passedAttempt = attempts.some((attempt) => Values.fields(attempt)['status'] === 'passed');
  if (run['result'] !== 'passed' || !passedAttempt) {
    return `${relMeasure}: invariant \`${id}\` did not pass on ${device}.`;
  }
  return null;
}

function checkInvariantMeasure(
  root: string,
  id: string,
  journeyId: string,
  requirePassedMeasures: boolean,
): string[] {
  const relMeasure = `test-results/journeys/measures/${journeyId}.json`;
  const measureFile = path.join(root, relMeasure);
  if (!existsSync(measureFile)) {
    return requirePassedMeasures
      ? [`${relMeasure}: missing passed journey measure for hard invariant \`${id}\`.`]
      : [];
  }
  let parsed: Record<string, unknown>;
  try {
    parsed = Values.fields(JSON.parse(readFileSync(measureFile, 'utf-8')));
  } catch {
    return [`${relMeasure}: invalid JSON measure file for invariant \`${id}\`.`];
  }
  const runs = Array.isArray(parsed['runs']) ? parsed['runs'] : [];
  if (runs.length === 0) {
    return [`${relMeasure}: recorded 0 device runs for invariant \`${id}\`.`];
  }
  return runs.flatMap((rawRun) => {
    const problem = checkMeasureRun(relMeasure, id, rawRun);
    return problem ? [problem] : [];
  });
}

function checkSingleInvariant(
  root: string,
  invariant: InvariantEntry,
  journeyById: ReadonlyMap<string, Journey>,
  options: PrimitivesProofOptions,
): string[] {
  const id = invariant.id ?? '(unnamed)';
  const journeyId = invariant.journey?.trim() ?? '';
  if (!journeyId || journeyId === 'not-written') {
    return [
      `${ImportPolicyMjs.registryFile}: invariant \`${id}\` has no active proof journey (\`${journeyId || 'missing'}\`).`,
    ];
  }
  const journey = journeyById.get(journeyId);
  if (!journey) {
    return [
      `${ImportPolicyMjs.registryFile}: invariant \`${id}\` references missing web journey \`${journeyId}\`.`,
    ];
  }
  const journeyPath = path.join(root, journey.file);
  if (!existsSync(journeyPath)) {
    return [`${journey.file}: proof journey file for invariant \`${id}\` does not exist.`];
  }
  const problems: string[] = [];
  const source = readFileSync(journeyPath, 'utf-8');
  if (Journeys.fieldOf(Journeys.headerOf(source), 'State') === 'draft') {
    problems.push(
      `${journey.file}: proof journey for invariant \`${id}\` is still \`State: draft\`; promote to \`State: retained\` after passing.`,
    );
  }
  if (!hasExecutableProof(source, journey.file)) {
    problems.push(
      `${journey.file}: proof journey for invariant \`${id}\` contains no executable assertions.`,
    );
  }
  const isProdOnly = ProductionProof.productionField(root, journey) === 'only';
  const mustHaveMeasure = isProdOnly
    ? (options.requireProductionMeasures ?? false)
    : (options.requirePassedMeasures ?? false);
  problems.push(...checkInvariantMeasure(root, id, journey.id, mustHaveMeasure));
  return problems;
}

export function checkPrimitivesProof(root: string, options: PrimitivesProofOptions = {}): string[] {
  const registry: RegistryShape | null = ImportPolicyMjs.readRegistry(root);
  if (!registry) {
    return [`${ImportPolicyMjs.registryFile}: missing primitives registry.`];
  }
  const invariants = registry.invariants ?? [];
  const knownIds = new Set(
    invariants
      .map((entry) => entry.id)
      .filter((entryId): entryId is string => typeof entryId === 'string'),
  );
  const problems: string[] = [];
  for (const requiredId of requiredInvariantIds) {
    if (!knownIds.has(requiredId)) {
      problems.push(
        `${ImportPolicyMjs.registryFile}: missing required hard invariant \`${requiredId}\` (expected all 4/4 hard invariants).`,
      );
    }
  }
  const journeyById = new Map(
    Journeys.journeys(root)
      .filter((j) => j.platform === 'web')
      .map((j) => [j.id, j]),
  );
  for (const invariant of invariants) {
    problems.push(...checkSingleInvariant(root, invariant, journeyById, options));
  }
  return problems;
}

if (import.meta.main) {
  const requirePassedMeasures = process.argv.includes('--require-passed-measures');
  const requireProductionMeasures = process.argv.includes('--require-production-measures');
  const problems = checkPrimitivesProof(process.cwd(), {
    requirePassedMeasures,
    requireProductionMeasures,
  });
  if (problems.length > 0) {
    console.error(
      [
        `Primitives proof check failed (${problems.length}).`,
        'Every hard invariant in docs/contributing/architecture/primitives.yaml must point to a retained passing proof journey.',
        '',
        ...problems,
      ].join('\n'),
    );
    process.exitCode = 1;
  } else {
    console.log(
      `All ${requiredInvariantIds.length}/${requiredInvariantIds.length} hard invariants in primitives.yaml resolve to retained proof journeys${requirePassedMeasures ? ' with verified passing measures' : ''}.`,
    );
  }
}
