import { availableParallelism, totalmem } from 'node:os';

import { changedFiles, findBase } from '@tools/check-base';
import { clearFindings, findingChecks, readFindings } from '@tools/findings';
import type { Finding } from '@tools/findings';
import { isDocsOnly } from '@tools/hooks/paths.mjs';
import { loadAdjustedParallel, localNxCacheEnv, withHostSlot } from '@tools/host-gate';

/**
 * Runs Nx targets for `validate`, `check` and the pre-push hook, so each one
 * prints a failing task's full output inline. Nx 23 picks the `summary` style
 * when an AI agent runs it, and that style leaves each failure in a file under
 * ~/.nx. See docs/contributing/setup/checks.md#validate.
 */

/** Every target that `validate` runs. CI runs the same list. */
export const validateTargets = [
  'typecheck',
  'test',
  'lint',
  'format-check',
  'lint-policy-test',
  'skill-tests',
  'audit-prod',
  'checks',
];

/**
 * The time a `validate --changed` run should take, in seconds. Above it, the
 * run warns. Measured on the 4-core GitHub runner on 2026-10-31 (CL-303): the
 * validate step's p50 was 64 s for the full run over 5 PRs, and 50 s for
 * --changed on a small PR. The budget leaves 20% over that.
 */
export const changedBudgetSeconds = 60;

/** The quick subset that `check` runs. */
export const checkTargets = ['typecheck', 'lint', 'format-check'];

function defaultParallelCount(
  cores = availableParallelism(),
  memoryBytes = Math.min(totalmem(), process.constrainedMemory() || Infinity),
) {
  const byCpu = Math.max(1, Math.floor(cores * 0.75));
  const byMemory = Math.max(1, Math.floor(memoryBytes / (4 * 1024 ** 3)));
  return Math.min(12, byCpu, byMemory);
}

function nxEnv(
  env: Record<string, string | undefined>,
  parallel = loadAdjustedParallel(defaultParallelCount()),
) {
  return { ...env, NX_PARALLEL: env.NX_PARALLEL ?? String(parallel) };
}

/** The `nx` arguments that run `targets` and print only failing tasks in full. */
export const runManyArgs = (targets: Array<string>) => [
  'run-many',
  '--outputStyle=static-failures-only',
  '-t',
  ...targets,
];

/** Runs Nx. `stdout` is `inherit`, or 2 to send its output to standard error. */
function runNx(
  args: Array<string>,
  env: Record<string, string | undefined>,
  stdout: 'inherit' | 2 = 'inherit',
) {
  return Bun.spawnSync([process.execPath, 'x', 'nx', ...args], {
    env: nxEnv(env),
    stdout,
    stderr: 'inherit',
  }).exitCode;
}

/** Runs `targets` with Nx and returns its exit code. */
export function runTargets(targets: Array<string>, env: Record<string, string | undefined>) {
  return runNx(runManyArgs(targets), env);
}

/**
 * The document that `validate --json` prints. `checks` names each check that
 * reported findings as data in this run, so a reader knows what the list
 * covers. `missing` names each check of `expected` that wrote no findings: it
 * stopped before the end, so it did not find nothing. A check that has not
 * moved to findings yet prints only text, and `exitCode` still counts it.
 */
export function findingsDocument(
  exitCode: number,
  byCheck: Record<string, Array<Finding>>,
  expected: ReadonlyArray<string> = findingChecks,
) {
  return {
    exitCode,
    checks: Object.keys(byCheck),
    missing: expected.filter((check) => !(check in byCheck)),
    findings: Object.values(byCheck).flat(),
  };
}

/**
 * Runs the validate targets and prints one JSON document of findings on
 * standard output. Nx prints to standard error, so standard output holds only
 * the document. Each moved check writes its findings to a file, because Nx
 * runs each check in a process of its own. See
 * docs/contributing/setup/checks.md#findings.
 */
function validateJson(root: string, env: Record<string, string | undefined>) {
  clearFindings(root);
  const exitCode = runNx(runManyArgs(validateTargets), env, 2);
  console.log(JSON.stringify(findingsDocument(exitCode, readFindings(root)), null, 2));
  return exitCode;
}

/**
 * What `validate --changed` runs for the files that differ from the base.
 * Without a base or a file list, everything runs. A docs-only change runs the
 * root checks. Any other change runs the validate targets of the affected Nx
 * projects, and the root checks, which read the whole tree.
 */
export function changedPlan(base: string | null, files: Array<string> | null) {
  if (base === null || files === null) {
    return { kind: 'full' as const, steps: [runManyArgs(validateTargets)] };
  }
  if (files.length === 0) {
    return { kind: 'none' as const, steps: [] };
  }
  const checks = runManyArgs(['checks']);
  if (files.every(isDocsOnly)) {
    return { kind: 'docs' as const, steps: [checks] };
  }
  const affected = validateTargets.filter((target) => target !== 'checks');
  return {
    kind: 'affected' as const,
    steps: [
      ['affected', `--base=${base}`, '--outputStyle=static-failures-only', '-t', ...affected],
      checks,
    ],
  };
}

/** Runs the plan for the change at `root` and reports the time against the budget. */
async function validateChanged(
  root: string,
  explicitBase: string | undefined,
  extraEnv: Record<string, string | undefined> = {},
) {
  const base = findBase(root, explicitBase ?? process.env.CHECK_BASE);
  const plan = changedPlan(base, base === null ? null : changedFiles(root, base));
  const why = {
    full: 'no base to compare with, so everything runs',
    none: 'nothing changed',
    docs: 'a docs-only change, so only the root checks run',
    affected: `the affected projects since ${base?.slice(0, 7)}, and the root checks`,
  }[plan.kind];
  console.log(`validate --changed: ${why}.`);
  const started = performance.now();
  const env = { ...process.env, CI: '1', ...extraEnv };
  const parallel = loadAdjustedParallel(defaultParallelCount());
  const concurrent = parallel >= 6 && plan.steps.length > 1;
  const stepParallel = concurrent
    ? Math.max(2, Math.floor(parallel / plan.steps.length))
    : parallel;
  // Each step runs to the end, so one report shows each failure. On a machine
  // with many cores the steps run at once. On a small CI runner they would
  // starve each other, and a timed test fails, so they run in turn.
  const start = (step: Array<string>) =>
    Bun.spawn([process.execPath, 'x', 'nx', ...step], {
      env: nxEnv(env, stepParallel),
      stdout: 'inherit',
      stderr: 'inherit',
    });
  const exits: Array<number> = [];
  if (concurrent) {
    exits.push(...(await Promise.all(plan.steps.map((step) => start(step).exited))));
  } else {
    for (const step of plan.steps) {
      exits.push(await start(step).exited);
    }
  }
  const code = exits.find((exit) => exit !== 0) ?? 0;
  const seconds = Math.round((performance.now() - started) / 1000);
  console.log(`validate --changed took ${seconds} s (budget ${changedBudgetSeconds} s).`);
  if (seconds > changedBudgetSeconds) {
    console.log(
      `::warning title=Over the check budget::validate --changed took ${seconds} s, more than ${changedBudgetSeconds} s.`,
    );
  }
  return code;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  if (args.includes('--quick')) {
    process.exit(runTargets(checkTargets, process.env));
  }
  const cacheEnv = await localNxCacheEnv();
  if (args.includes('--json')) {
    if (args.includes('--changed')) {
      console.error('validate --json runs every target. Run it without --changed and --quick.');
      process.exit(2);
    }
    process.exit(validateJson(process.cwd(), { ...process.env, CI: '1', ...cacheEnv }));
  }
  const code = await withHostSlot('validate', 2, () => {
    if (args.includes('--changed')) {
      const at = args.indexOf('--base');
      return validateChanged(process.cwd(), at === -1 ? undefined : args[at + 1], cacheEnv);
    }
    // CI=1 for validate, so its Nx cache keys match CI's. See docs/contributing/setup/nx.md#cache-keys.
    return Promise.resolve(runTargets(validateTargets, { ...process.env, CI: '1', ...cacheEnv }));
  });
  process.exit(code);
}
