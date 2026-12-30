import { appendFileSync, existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';

import * as CheckJourneys from '@tools/check-journeys';
import * as Dev from '@tools/dev';
import type { DevApp } from '@tools/dev';
import * as DevProxy from '@tools/dev-proxy';
import * as HostGate from '@tools/host-gate';
import * as CoreProof from '@tools/journeys/core-proof';
import * as Hunt from '@tools/journeys/hunt';
import * as Journeys from '@tools/journeys/journeys';
import type { Journey } from '@tools/journeys/journeys';
import * as Measures from '@tools/journeys/measures';
import type { DeviceRun } from '@tools/journeys/measures';
import { nativeMain } from '@tools/journeys/native';
import * as ProductionProof from '@tools/journeys/production-proof';
import * as Shard from '@tools/journeys/shard';
import * as Warm from '@tools/journeys/warm';
import { webAppOf } from '@tools/journeys/web-app';
import { parse } from 'yaml';

/**
 * Runs one journey (`mise exec -- bun run journey <id>`) or every web journey (`--all`)
 * against the web app on each active device in `webDevices`, reusing or starting dev servers.
 * `--native <ios|android>` runs native journeys; `--hunt <count>` runs the flake hunt.
 */

const overheadMs = 20_000;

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

function guideLink(env: Sink['env']) {
  const { GITHUB_REPOSITORY: repository, GITHUB_SHA: sha } = env;
  const base =
    repository && sha
      ? `${env['GITHUB_SERVER_URL'] ?? 'https://github.com'}/${repository}/blob/${sha}/`
      : '';
  return `${base}docs/contributing/end-to-end-testing.md`;
}

function noJourneyNotice(sink: Sink) {
  const link = guideLink(sink.env);
  sink.log('No web journey exists yet. Nothing ran.');
  sink.log(
    `::warning title=No journey ran::No web journey exists yet, so this check tested nothing. Add one at features/<feature>/journeys/<id>.journey.ts. See ${link}`,
  );
  if (sink.env['GITHUB_STEP_SUMMARY']) {
    appendFileSync(
      sink.env['GITHUB_STEP_SUMMARY'],
      `**No journey ran.** The journeys check passed with nothing to run. Add a web journey at \`features/<feature>/journeys/<id>.journey.ts\`. See [end-to-end testing](${link}).\n`,
    );
  }
}

async function allUp(apps: ReadonlyArray<DevApp>, urls: ReadonlyMap<string, string>) {
  const states = await Promise.all(
    apps.map((app) => DevProxy.isUp(urls.get(app.name) ?? '', app.health)),
  );
  return states.every(Boolean);
}

/** Cancel the deadline on exit so it doesn't keep the journey process alive. */
export async function stopServers(
  dev: Pick<Bun.Subprocess, 'kill' | 'exited'>,
  timeoutMs = 15_000,
) {
  dev.kill('SIGINT');
  const deadline = setTimeout(() => dev.kill('SIGKILL'), timeoutMs);
  try {
    await dev.exited;
  } finally {
    clearTimeout(deadline);
  }
}

/** Starts the missing dev servers through the dev command, and waits until each one answers. */
async function startServers(
  root: string,
  apps: ReadonlyArray<DevApp>,
  urls: Map<string, string>,
): Promise<Bun.Subprocess> {
  const only = apps.map((app) => app.folder).join(',');
  const dev = Bun.spawn([process.execPath, 'tools/dev.ts', ...(only ? ['--only', only] : [])], {
    cwd: root,
    stdout: 'inherit',
    stderr: 'inherit',
  });
  const until = Date.now() + 180_000;
  while (Date.now() < until) {
    if (dev.exitCode !== null) {
      throw new Error(`The dev command stopped (exit ${dev.exitCode}). Read its output above.`);
    }
    // On a fresh machine portless get does not report HTTPS until the proxy writes its TLS marker.
    for (const app of apps) {
      urls.set(app.name, Dev.urlOf(root, app.name));
    }
    if (await allUp(apps, urls)) {
      return dev;
    }
    await Bun.sleep(500);
  }
  await stopServers(dev);
  throw new Error('The dev servers did not answer within 180 seconds.');
}

/** The folder that holds the tries that the journey test writes in each run. */
const runsRoot = (root: string) => path.join(root, 'test-results/journeys/runs');

/** Where the journey test writes the measures of each try in this run. */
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
  // Each journey runs once on each active device.
  {
    args = [],
    tries = Journeys.activeWebDevices(env).length,
    // Each test gets the largest single journey budget, not the sum: a hung
    // test then fails on its own budget instead of eating the whole run.
    testBudgetSeconds = budgetSeconds,
  }: { args?: ReadonlyArray<string>; tries?: number; testBudgetSeconds?: number } = {},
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
        ...process.env,
        ...env,
        JOURNEY_BASE_URL: baseUrl,
        JOURNEY_BUDGET_MS: String(testBudgetSeconds * 1000),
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
 * Writes the measures file of each journey that ran and reports any failed budgets.
 */
export function collect(
  root: string,
  selected: ReadonlyArray<Journey>,
  dir: string,
  env: Sink['env'] = process.env,
) {
  const runs = new Map<string, DeviceRun[]>();
  const failed: string[] = [];
  for (const journey of selected) {
    const list = Measures.deviceRuns('web', Measures.webAttempts(dir, journey));
    runs.set(journey.id, list);
    const where = Measures.writeMeasures(root, journey, list);
    failed.push(...Measures.failedRuns(journey, list, where));
    for (const device of Journeys.activeWebDevices(env)) {
      if (
        !list.some(
          (run) =>
            run.device === device.name &&
            run.result === 'passed' &&
            run.attempts.some((attempt) => attempt.status === 'passed'),
        )
      ) {
        failed.push(
          `${journey.file}: no successful execution record on ${device.name}. See ${where}.`,
        );
      }
    }
  }
  return { runsOf: (journey: Journey) => runs.get(journey.id) ?? [], failed };
}

export function localWebJourneys(root: string, all: ReadonlyArray<Journey>) {
  return all.filter(
    (item) => item.platform === 'web' && ProductionProof.productionField(root, item) !== 'only',
  );
}

/** The journeys that `id` selects: one by its ID, or each non-`only` web journey for `--all` and `--hunt`. */
function select(
  root: string,
  all: ReadonlyArray<Journey>,
  id: string | undefined,
): Journey[] | string {
  if (id === '--production') {
    return all.filter((item) => item.platform === 'web');
  }
  if (id === '--hunt' || id === '--all') {
    return localWebJourneys(root, all);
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

const budgetSum = (root: string, selected: ReadonlyArray<Journey>) =>
  selected.reduce((sum, journey) => sum + Journeys.budgetOf(root, journey), 0);

function budgetMax(root: string, selected: ReadonlyArray<Journey>): number {
  let max = 0;
  for (const journey of selected) {
    max = Math.max(max, Journeys.budgetOf(root, journey));
  }
  return max;
}

type Budgets = Exclude<ReturnType<typeof Measures.budgetsOf>, string>;

function deployUrlOf(root: string): string | undefined {
  const file = path.join(root, 'clutch.yaml');
  if (!existsSync(file)) {
    return undefined;
  }
  const config: { deploy?: { url?: unknown } } | null = parse(readFileSync(file, 'utf-8'));
  return typeof config?.deploy?.url === 'string' ? config.deploy.url : undefined;
}

export const zeroWorkRequired = (env: Sink['env']): boolean =>
  env['JOURNEY_REQUIRE_NONEMPTY'] === '1';

export function countPassedAttempts(
  selected: ReadonlyArray<Journey>,
  runsOf: (journey: Journey) => ReadonlyArray<DeviceRun>,
): number {
  return selected.reduce(
    (sum, journey) =>
      sum +
      runsOf(journey).reduce(
        (acc, run) => acc + run.attempts.filter((attempt) => attempt.status === 'passed').length,
        0,
      ),
    0,
  );
}

async function runJourneys(
  root: string,
  selected: ReadonlyArray<Journey>,
  url: string,
  budgets: Budgets,
  sink: Sink,
  apiUrl?: string,
) {
  if (selected.length === 0) {
    sink.error('Zero-work guard: 0 Playwright journeys selected; failing closed.');
    return 1;
  }
  const budget = budgetSum(root, selected);
  const dir = runsDir(root);
  const code = await runPlaywright(
    root,
    selected.map((journey) => journey.file),
    url,
    budget,
    {
      ...HostGate.journeyWorkerEnv(sink.env),
      ...(apiUrl ? { JOURNEY_API_URL: apiUrl } : {}),
      JOURNEY_MEASURES_DIR: dir,
      JOURNEY_BUDGETS: JSON.stringify(budgets),
      JOURNEY_INBOX: JSON.stringify(Journeys.inboxCommandOf(root) ?? []),
    },
    { testBudgetSeconds: budgetMax(root, selected) },
  );
  const { runsOf, failed } = collect(root, selected, dir, sink.env);
  for (const line of failed) {
    sink.error(line);
  }
  if (code !== 0) {
    return code;
  }
  if (failed.length > 0) {
    return 1;
  }
  if (countPassedAttempts(selected, runsOf) === 0) {
    sink.error('Zero-work guard: 0 Playwright journey tests executed; failing closed.');
    return 1;
  }
  const unproven = CoreProof.unprovenCore(root, selected, runsOf, sink.env);
  for (const problem of unproven) {
    sink.error(problem);
  }
  return unproven.length > 0 ? 1 : 0;
}

/** Runs the journeys that prove production against a deployed URL. */
async function runProduction(root: string, found: ReadonlyArray<Journey>, url: string, sink: Sink) {
  const budgets = Measures.budgetsOf(root);
  if (typeof budgets === 'string') {
    sink.error(budgets);
    return 1;
  }
  const selected = await ProductionProof.productionJourneys(root, found, sink.env, url);
  if (typeof selected === 'string') {
    sink.error(selected);
    return 1;
  }
  return runJourneys(root, selected, url, budgets, sink);
}

function runDeployOnly(
  root: string,
  found: ReadonlyArray<Journey>,
  id: string | undefined,
  sink: Sink,
): Promise<number> {
  const deployedUrl = deployUrlOf(root);
  if (!deployedUrl) {
    sink.error(`Journey \`${id}\` is Production: only, and clutch.yaml names no deploy.url.`);
    return Promise.resolve(1);
  }
  const budgets = Measures.budgetsOf(root);
  if (typeof budgets === 'string') {
    sink.error(budgets);
    return Promise.resolve(1);
  }
  return runJourneys(root, found, deployedUrl, budgets, sink);
}

async function runWithServers(
  root: string,
  selected: ReadonlyArray<Journey>,
  id: string | undefined,
  budgets: Budgets,
  sink: Sink,
  repeat: number | undefined,
): Promise<number> {
  const web = webAppOf(root);
  if (typeof web === 'string') {
    sink.error(web);
    return 1;
  }
  const apps = Dev.devApps(root).filter((app) => app.name === web.name || app.health === '/health');
  const urls = new Map(apps.map((app) => [app.name, Dev.urlOf(root, app.name)]));
  const started = (await allUp(apps, urls)) ? null : await startServers(root, apps, urls);
  try {
    const url = urls.get(web.name) ?? '';
    // Compile the studio client graph once, before the device projects
    // cold-start the same routes at once against the dev server.
    if (url) {
      await Warm.warmWeb(url);
    }
    const api = apps.find((app) => app.folder === 'apps/api');
    const apiUrl = api ? urls.get(api.name) : undefined;
    return id === '--hunt'
      ? await Hunt.hunt(root, selected, repeat ?? 0, sink, (env, args, tries) =>
          runPlaywright(
            root,
            selected.map((journey) => journey.file),
            url,
            budgetSum(root, selected),
            {
              ...env,
              ...(apiUrl ? { JOURNEY_API_URL: apiUrl } : {}),
              JOURNEY_BUDGETS: JSON.stringify(budgets),
            },
            { args, tries, testBudgetSeconds: budgetMax(root, selected) },
          ),
        )
      : await runJourneys(root, selected, url, budgets, sink, apiUrl);
  } finally {
    if (started) {
      await stopServers(started);
    }
  }
}

/** Runs the selected journeys. Returns the exit code. Exported for the runner's tests. */
export async function main(
  root: string,
  id: string | undefined,
  sink: Sink = consoleSink,
  productionUrl?: string,
  repeat?: number,
): Promise<number> {
  const found = select(root, Journeys.journeys(root), id);
  if (typeof found === 'string') {
    sink.error(found);
    return 1;
  }
  if (id === '--hunt' && !(Number.isInteger(repeat) && (repeat ?? 0) > 0)) {
    sink.error('--hunt needs a whole number of runs, such as `--hunt 20`.');
    return 1;
  }
  if (id === '--production' && !productionUrl) {
    sink.error('--production needs the URL to prove.');
    return 1;
  }
  if (productionUrl) {
    return runProduction(root, found, productionUrl, sink);
  }
  if (ProductionProof.deployOnly(root, found, id)) {
    return runDeployOnly(root, found, id, sink);
  }
  const budgets = Measures.budgetsOf(root);
  if (typeof budgets === 'string') {
    sink.error(budgets);
    return 1;
  }
  if (id === '--all') {
    const missing = CheckJourneys.missingJourneys(root, Journeys.journeys(root), 'web');
    if (missing.length > 0) {
      sink.error(`Features with web screens need web journeys:\n${missing.join('\n')}`);
      return 1;
    }
  }
  if (found.length === 0) {
    if (zeroWorkRequired(sink.env)) {
      sink.error('Zero-work guard: 0 web journeys selected; failing closed.');
      return 1;
    }
    noJourneyNotice(sink);
    return 0;
  }
  const sharded =
    id === '--all' ? Shard.selectJourneyShard(root, found, sink.env['JOURNEY_SHARD']) : found;
  if (typeof sharded === 'string') {
    sink.error(sharded);
    return 1;
  }
  return await runWithServers(root, sharded, id, budgets, sink, repeat);
}

function requirePlatform(value: string | undefined) {
  if (value !== 'ios' && value !== 'android') {
    throw new Error('Expected ios or android.');
  }
  return value;
}
if (import.meta.main) {
  try {
    const [first, platform, journey] = process.argv.slice(2);
    process.exitCode =
      first === '--native'
        ? await nativeMain(process.cwd(), requirePlatform(platform), journey ? { journey } : {})
        : await HostGate.withHostSlot('journeys', 1, () =>
            main(
              process.cwd(),
              first,
              undefined,
              first === '--production' ? platform : undefined,
              first === '--hunt' ? Number(platform) : undefined,
            ),
          );
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}
