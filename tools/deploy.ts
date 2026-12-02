import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

import type { Run } from '@tools/github/run';
import { parse } from 'yaml';

/**
 * Deploys a green `main` and proves it, from `.github/workflows/deploy.yml`.
 * `deploy:` in clutch.yaml names the command and the production URL:
 *
 * - `run` deploys. A project that names a deploy and fails it is red, so a
 *   skipped deploy cannot look green.
 * - `prove` runs the core journeys on production, and runs them once more on
 *   a failure. A second failure marks the deploy red, and the session that
 *   merged reverts the PR or fixes forward.
 * - `check` fails a project with a shippable app and no deploy.
 *
 * See docs/principles/proof-gates-code.md#a-gate-with-no-proof-fails.
 */
export type Deploy = { command: Array<string>; url: string };

export function deployOf(root: string) {
  const file = path.join(root, 'clutch.yaml');
  if (!existsSync(file)) {
    return null;
  }
  return (parse(readFileSync(file, 'utf-8')) as { deploy?: Deploy } | null)?.deploy ?? null;
}

/** The problem with a project that ships an app and names no deploy, or null. */
export function deployProblem(root: string) {
  if (deployOf(root)) {
    return null;
  }
  const apps = path.join(root, 'apps');
  const shippable =
    existsSync(apps) &&
    readdirSync(apps).some((name) => {
      const manifest = path.join(apps, name, 'package.json');
      if (!existsSync(manifest)) {
        return false;
      }
      const tags = (
        JSON.parse(readFileSync(manifest, 'utf-8')) as { nx?: { tags?: Array<string> } }
      ).nx?.tags;
      return !tags?.includes('platform:cli') && !tags?.includes('platform:native');
    });
  return shippable
    ? 'clutch.yaml names no `deploy:`, so nothing puts this project in production. Name its command and url.'
    : null;
}

/** Deploys. Returns the exit code. */
export async function runDeploy(root: string, run: Run, log: (line: string) => void) {
  const deploy = deployOf(root);
  if (!deploy) {
    log('::notice title=No deploy::clutch.yaml names no `deploy:`. Nothing deployed.');
    return 0;
  }
  const result = await run(deploy.command);
  if (!result.ok) {
    log(`::error title=Deploy failed::${result.err || result.out}`);
    return 1;
  }
  return 0;
}

/** How many lines of a failed journey run the deploy log keeps. */
const failedLines = 120;

/**
 * The output of a failed journey run, folded into a log group, so the deploy
 * log says which journey failed and why.
 */
function failedRun(which: string, result: { out?: string; err?: string }) {
  const lines = `${result.out ?? ''}\n${result.err ?? ''}`.trim().split('\n').slice(-failedLines);
  return [`::group::The ${which} production journey run failed`, ...lines, '::endgroup::'].join(
    '\n',
  );
}

/** Proves production. Returns the exit code. */
export async function prove(root: string, run: Run, sha: string, log: (line: string) => void) {
  const deploy = deployOf(root);
  if (!deploy) {
    log('::notice title=No deploy::clutch.yaml names no `deploy:`. Nothing to prove.');
    return 0;
  }
  const journeys = ['bun', 'tools/journeys/run.ts', '--production', deploy.url];
  const first = await run(journeys);
  if (first.ok) {
    return 0;
  }
  log(failedRun('first', first));
  const again = await run(journeys);
  if (again.ok) {
    log('::warning title=Production journey flake::It failed once and passed on the rerun.');
    return 0;
  }
  log(failedRun('second', again));
  log(
    `::error title=Production proof failed::${deploy.url} failed its core journeys twice after ${sha.slice(0, 7)}. Revert the PR or fix forward. See docs/contributing/operations/rollback.md#revert-a-merged-pull-request.`,
  );
  return 1;
}

const spawnRun: Run = async (command) => {
  const child = Bun.spawn(command, { stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { ok: code === 0, out, err };
};

if (import.meta.main) {
  const [action, sha = ''] = process.argv.slice(2);
  const root = process.cwd();
  if (action === 'run') {
    process.exitCode = await runDeploy(root, spawnRun, console.log);
  } else if (action === 'prove') {
    process.exitCode = await prove(root, spawnRun, sha, console.log);
  } else if (action === 'check') {
    const problem = deployProblem(root);
    if (problem) {
      console.error(problem);
      process.exitCode = 1;
    }
  } else {
    console.error('Usage: bun tools/deploy.ts run | prove <sha> | check');
    process.exitCode = 2;
  }
}
