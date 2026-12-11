import { appendFileSync, existsSync, readdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';

import { missingJourneys } from '@tools/check-journeys';
import { deployOf } from '@tools/deploy';
import { devApps, isUp, urlOf, withLocalhostNames } from '@tools/dev';
import type { DevApp } from '@tools/dev';
import { journeyWorkerEnv, withHostSlot } from '@tools/host-gate';
import { unprovenCore } from '@tools/journeys/core-proof';
import { hunt } from '@tools/journeys/hunt';
import { budgetOf, inboxCommandOf, journeys, webDevices } from '@tools/journeys/journeys';
import type { Journey } from '@tools/journeys/journeys';
import {
  budgetsOf,
  deviceRuns,
  failedRuns,
  webAttempts,
  writeMeasures,
} from '@tools/journeys/measures';
import type { DeviceRun } from '@tools/journeys/measures';
import { nativeMain } from '@tools/journeys/native';
import { deployOnly, productionField, productionJourneys } from '@tools/journeys/production';
import { webAppOf } from '@tools/journeys/web-app';
import type { Platform } from '@tools/native/device-host';

/**
 * Runs one journey: `mise exec -- bun run journey <id>`. `--all` runs every
 * web journey in one browser run, as CI and the pre-push hook do. A web journey runs
 * in Playwright against the web app, which `journeys.webApp` in clutch.yaml
 * names, or the one app under apps/ with a web entry, on each device in
 * `webDevices`. Running servers are used again. When
 * a server is down, the runner starts the missing ones through `tools/dev.ts`,
 * then stops only what it started. A journey that runs past its budget fails.
 * A journey runs once on each device, with no retry, so a failed run fails.
 * Each journey writes its measures file.
 * With no web journey, `--all` passes and says so: a warning annotation and a
 * line in the step summary. `--native <ios|android>` runs each native journey
 * on the booted device of the device host. `--hunt <count>` is the nightly
 * flake hunt: it runs each web journey `count` times on each device with no
 * retry, and prints the first-run failures of each journey. It passes when
 * the journeys fail, because it only measures. It writes no measures.
 * See docs/contributing/end-to-end-testing.md#devices.
 */

/** Time for Playwright to start and to stop the browser, on top of the journey budget. */
const overheadMs = 20_000;

/** Where a run writes its lines. The CLI uses the console and the process environment. */
export type Sink = {
  env: Record<string, string | undefined>;
  log: (line: string) => void;
  error: (line: string) => void;
};

const consoleSink: Sink = {
  env: process.env,
  log: (line) => console.log(line),
  error: (line) => console.error(line),
};

/** The end-to-end testing guide: its GitHub page at this commit in a GitHub Actions run, else its path. */
function guideLink(env: Sink['env']) {
  const { GITHUB_REPOSITORY: repository, GITHUB_SHA: sha } = env;
  const base =
    repository && sha
      ? `${env.GITHUB_SERVER_URL ?? 'https://github.com'}/${repository}/blob/${sha}/`
      : '';
  return `${base}docs/contributing/end-to-end-testing.md`;
}

/** Says that the run tested nothing, so a required check that runs no journey is visible. */
function noJourneyNotice(sink: Sink) {
  const link = guideLink(sink.env);
  sink.log('No web journey exists yet. Nothing ran.');
  sink.log(
    `::warning title=No journey ran::No web journey exists yet, so this check tested nothing. Add one at features/<feature>/journeys/<id>.pw.ts. See ${link}`,
  );
  if (sink.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(
      sink.env.GITHUB_STEP_SUMMARY,
      `**No journey ran.** The journeys check passed with nothing to run. Add a web journey at \`features/<feature>/journeys/<id>.pw.ts\`. See [end-to-end testing](${link}).\n`,
    );
  }
}

async function allUp(apps: ReadonlyArray<DevApp>, urls: ReadonlyMap<string, string>) {
  const states = await Promise.all(apps.map((app) => isUp(urls.get(app.name) ?? '', app.health)));
  return states.every(Boolean);
}

/** Starts the missing dev servers through the dev command, and waits until each one answers. */
async function startServers(
  root: string,
  apps: ReadonlyArray<DevApp>,
  urls: ReadonlyMap<string, string>,
): Promise<Bun.Subprocess> {
  const dev = Bun.spawn([process.execPath, 'tools/dev.ts'], {
    cwd: root,
    stdout: 'inherit',
    stderr: 'inherit',
  });
  const until = Date.now() + 180_000;
  while (Date.now() < until) {
    if (dev.exitCode !== null) {
      throw new Error(`The dev command stopped (exit ${dev.exitCode}). Read its output above.`);
    }
    if (await allUp(apps, urls)) {
      return dev;
    }
    await Bun.sleep(500);
  }
  dev.kill('SIGINT');
  await dev.exited;
  throw new Error('The dev servers did not answer within 180 seconds.');
}

async function stopServers(dev: Bun.Subprocess) {
  dev.kill('SIGINT');
  const stopped = await Promise.race([dev.exited, Bun.sleep(15_000).then(() => null)]);
  if (stopped === null) {
    dev.kill('SIGKILL');
    await dev.exited;
  }
}

/** The folder that holds the tries that the journey test writes in each run. */
const runsRoot = (root: string) => path.join(root, 'test-results/journeys/runs');

/**
 * Where the journey test writes the measures of each try in this run. Each
 * run has its own folder, so two runs do not mix. A folder older than a day is deleted.
 */
function runsDir(root: string) {
  const parent = runsRoot(root);
  const now = Date.now();
  if (existsSync(parent)) {
    for (const entry of readdirSync(parent)) {
      const folder = path.join(parent, entry);
      // Another run may delete the folder first.
      const changed = statSync(folder, { throwIfNoEntry: false })?.mtimeMs ?? now;
      if (now - changed > 86_400_000) {
        rmSync(folder, { recursive: true, force: true });
      }
    }
  }
  return path.join(parent, `${process.pid}-${now}`);
}

async function runPlaywright(
  root: string,
  files: ReadonlyArray<string>,
  baseUrl: string,
  budgetSeconds: number,
  env: Record<string, string>,
  // Each journey runs once on each device.
  { args = [] as ReadonlyArray<string>, tries = webDevices.length as number } = {},
) {
  const run = Bun.spawn(
    [
      path.join(root, 'node_modules/.bin/playwright'),
      'test',
      '--config',
      'tools/journeys/playwright.config.ts',
      ...args,
      ...files,
    ],
    {
      cwd: root,
      env: {
        ...withLocalhostNames(),
        ...journeyWorkerEnv(),
        ...env,
        JOURNEY_BASE_URL: baseUrl,
        JOURNEY_BUDGET_MS: String(budgetSeconds * 1000),
      },
      stdout: 'inherit',
      stderr: 'inherit',
    },
  );
  const late = setTimeout(() => run.kill('SIGKILL'), budgetSeconds * 1000 * tries + overheadMs);
  const code = await run.exited;
  clearTimeout(late);
  if (run.signalCode === 'SIGKILL') {
    console.error(
      `${files.join(', ')} ran past the budget of ${budgetSeconds} s. Make the journey shorter, or raise \`Budget:\` in its header and give the reason.`,
    );
    return 1;
  }
  return code;
}

/**
 * Writes the measures file of each journey that ran. Returns the runs of each
 * journey, and a line for each device run that failed, which names a measured
 * budget that failed.
 */
function collect(root: string, selected: ReadonlyArray<Journey>, dir: string) {
  const runs = new Map<string, Array<DeviceRun>>();
  const failed: Array<string> = [];
  for (const journey of selected) {
    const list = deviceRuns('web', webAttempts(dir, journey));
    runs.set(journey.id, list);
    const where = writeMeasures(root, journey, list);
    failed.push(...failedRuns(journey, list, where));
  }
  return { runsOf: (journey: Journey) => runs.get(journey.id) ?? [], failed };
}

/**
 * The journeys that `id` selects: one by its ID, or each web journey for
 * `--all` and `--hunt`. Those two leave out each `Production: only` journey,
 * which needs a deployed site.
 */
function select(
  root: string,
  all: ReadonlyArray<Journey>,
  id: string | undefined,
  productionUrl: string | undefined,
): Array<Journey> | string {
  if (id === '--production') {
    return productionUrl
      ? all.filter((item) => item.platform === 'web')
      : '--production needs the URL to prove.';
  }
  if (id === '--all' || id === '--hunt') {
    return all.filter((item) => item.platform === 'web' && productionField(root, item) !== 'only');
  }
  const journey = all.find((item) => item.id === id);
  if (journey === undefined) {
    const known = all.map((item) => item.id).join(', ') || 'none';
    return `${id ? `No journey has the ID \`${id}\`.` : 'Name a journey.'} Run \`mise exec -- bun run journey <id>\`. Known journeys: ${known}.`;
  }
  if (journey.platform === 'native') {
    return 'Native journeys run on the device host: `mise exec -- bun run journey --native <ios|android>`. See docs/contributing/end-to-end-testing.md#native-journeys.';
  }
  return [journey];
}

/** The time budget of a run: the budgets of its journeys added up, in seconds. */
const budgetSum = (root: string, selected: ReadonlyArray<Journey>) =>
  selected.reduce((sum, journey) => sum + budgetOf(root, journey), 0);

type Budgets = Exclude<ReturnType<typeof budgetsOf>, string>;

async function runJourneys(
  root: string,
  selected: ReadonlyArray<Journey>,
  url: string,
  budgets: Budgets,
  sink: Sink,
) {
  const budget = budgetSum(root, selected);
  const dir = runsDir(root);
  const code = await runPlaywright(
    root,
    selected.map((journey) => journey.file),
    url,
    budget,
    {
      JOURNEY_MEASURES_DIR: dir,
      JOURNEY_BUDGETS: JSON.stringify(budgets),
      JOURNEY_INBOX: JSON.stringify(inboxCommandOf(root) ?? []),
    },
  );
  const { runsOf, failed } = collect(root, selected, dir);
  for (const line of failed) {
    sink.error(line);
  }
  if (code !== 0) {
    return code;
  }
  if (failed.length > 0) {
    return 1;
  }
  const unproven = unprovenCore(root, selected, runsOf);
  for (const problem of unproven) {
    sink.error(problem);
  }
  return unproven.length > 0 ? 1 : 0;
}

/** Runs the journeys that prove a deployed URL. With none, production has no proof. */
function runProduction(root: string, found: ReadonlyArray<Journey>, url: string, sink: Sink) {
  const selected = productionJourneys(root, found);
  const budgets = budgetsOf(root);
  if (typeof budgets === 'string') {
    sink.error(budgets);
    return 1;
  }
  if (selected.length === 0) {
    sink.error(
      'No core journey exists, and no journey says `Production: yes`, so production has no proof. Add a journey with a `Core:` line, or a read-only journey with `Production: yes`.',
    );
    return 1;
  }
  return runJourneys(root, selected, url, budgets, sink);
}

/** Runs one `Production: only` journey against the `deploy.url` of clutch.yaml. */
function runOnDeploy(root: string, journey: Journey, sink: Sink) {
  const url = deployOf(root)?.url;
  if (url) {
    return runProduction(root, [journey], url, sink);
  }
  sink.error(
    `\`${journey.id}\` says \`Production: only\`, and clutch.yaml names no \`deploy.url\` to run it on.`,
  );
  return 1;
}

/** Runs the selected journeys. Returns the exit code. Exported for the runner's tests. */
export async function main(
  root: string,
  id: string | undefined,
  sink: Sink = consoleSink,
  productionUrl?: string,
  repeat?: number,
): Promise<number> {
  const found = select(root, journeys(root), id, productionUrl);
  if (typeof found === 'string') {
    sink.error(found);
    return 1;
  }
  const onDeploy = deployOnly(root, found, id);
  if (onDeploy) {
    return runOnDeploy(root, onDeploy, sink);
  }
  if (id === '--hunt' && !(Number.isInteger(repeat) && (repeat ?? 0) > 0)) {
    sink.error('--hunt needs a whole number of runs, such as `--hunt 20`.');
    return 1;
  }
  if (productionUrl) {
    return runProduction(root, found, productionUrl, sink);
  }
  const selected = found;
  const budgets = budgetsOf(root);
  if (typeof budgets === 'string') {
    sink.error(budgets);
    return 1;
  }
  if (selected.length === 0) {
    // A feature that ships a screen and has no journey is a gate with no proof.
    const missing = missingJourneys(root, journeys(root));
    if (missing.length > 0) {
      sink.error(`No journey ran, and a feature ships a screen:\n${missing.join('\n')}`);
      return 1;
    }
    noJourneyNotice(sink);
    return 0;
  }
  const web = webAppOf(root);
  if (typeof web === 'string') {
    sink.error(web);
    return 1;
  }
  const apps = devApps(root);
  const urls = new Map(apps.map((app) => [app.name, urlOf(root, app.name)]));
  const started = (await allUp(apps, urls)) ? null : await startServers(root, apps, urls);
  // A step that reads a public route of the API, such as `serverText`, finds it here.
  const api = apps.find((app) => app.folder === 'apps/api');
  if (api) {
    process.env.JOURNEY_API_URL = urls.get(api.name);
  }
  try {
    const url = urls.get(web.name) ?? '';
    return id === '--hunt'
      ? await hunt(root, selected, repeat ?? 0, sink, (env, args, tries) =>
          runPlaywright(
            root,
            selected.map((journey) => journey.file),
            url,
            budgetSum(root, selected),
            { ...env, JOURNEY_BUDGETS: JSON.stringify(budgets) },
            { args, tries },
          ),
        )
      : await runJourneys(root, selected, url, budgets, sink);
  } finally {
    if (started) {
      await stopServers(started);
    }
  }
}

if (import.meta.main) {
  try {
    const [first, platform] = process.argv.slice(2);
    const prod = first === '--production' ? platform : undefined;
    const huntN = first === '--hunt' ? Number(platform) : undefined;
    process.exitCode =
      first === '--native'
        ? await nativeMain(process.cwd(), platform as Platform)
        : await withHostSlot('journeys', 1, () =>
            main(process.cwd(), first, undefined, prod, huntN),
          );
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
