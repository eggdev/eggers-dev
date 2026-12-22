import { existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

import type {
  AgentStatsDocument,
  GithubStats,
  T3Stats,
  UsageStats,
} from '@repo/bank/contract/agent-stats';
import { readAgentStats } from '@repo/bank/contract/agent-stats-check';
import * as Github from '@tools/agent-stats/github';
import type { GithubCache, Search } from '@tools/agent-stats/github';
import * as RawLogs from '@tools/agent-stats/raw-logs';
import * as T3Runs from '@tools/agent-stats/t3-runs';
import * as Usage from '@tools/agent-stats/usage';
import type { MachineRead } from '@tools/agent-stats/usage';

/*
 * The agent stats collector. It measures how much the owner uses AI coding
 * agents from three sources that stay apart, GitHub attribution, T3 Code's
 * runs and T3 Code's token usage, and sends the document to the studio. It
 * calls no model. See docs/contributing/architecture/agent-stats.md.
 *
 *   bun tools/agent-stats.ts --dry-run          prints the document, sends nothing
 *   op-env-run agent-stats -- bun tools/agent-stats.ts --ssh dev-hub=Mac\ mini
 *
 * The upload authenticates with a Cloudflare Access service token from
 * `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET`, which it never prints.
 */

export type CollectOptions = {
  /** The local T3 Code folder, `~/.t3`. */
  readonly t3Home: string;
  /** The home folder whose session logs the fallback counts. */
  readonly home: string;
  /** The name of this machine in the studio. */
  readonly label: string;
  /** Other machines whose T3 Code usage summary is read over ssh, with their names. */
  readonly ssh: ReadonlyArray<{ readonly host: string; readonly label: string }>;
  readonly cacheDir: string;
  readonly timeZone: string;
  readonly skip: ReadonlySet<'github' | 't3' | 'usage'>;
  /** The GitHub login whose commits and pull requests count, or '' to ask `gh`. */
  readonly githubLogin: string;
};

export type CollectDeps = {
  readonly now: () => number;
  readonly search: Search;
  /** The text of a file on a machine over ssh. */
  readonly sshRead: (host: string, file: string) => Promise<string>;
  readonly githubLogin: () => Promise<string>;
  readonly log: (line: string) => void;
};

const summaryFile = 'userdata/usage-summary-cache-v1.json';

async function readJson<T>(file: string, empty: T): Promise<T> {
  return existsSync(file) ? (JSON.parse(await Bun.file(file).text()) as T) : empty;
}

const log = (line: string) => process.stderr.write(`${line}\n`);

/**
 * The machines of `--ssh host=label`. A machine with no label is "Machine 2",
 * "Machine 3" and on, so the document never holds a host name.
 */
export function sshMachines(entries: ReadonlyArray<string>) {
  return entries.map((entry, index) => {
    const [host = '', ...rest] = entry.split('=');
    const label = rest.join('=').trim();
    return { host, label: label || `Machine ${String(index + 2)}` };
  });
}

/** The runs of T3 Code on this machine. */
function collectT3(options: CollectOptions, asOf: string): T3Stats {
  const file = path.join(options.t3Home, 'userdata/statev2.sqlite');
  if (!existsSync(file)) {
    throw new Error(`T3 Code's database is not at ${file}.`);
  }
  const db = T3Runs.openT3(file);
  try {
    return T3Runs.readT3Runs(db, asOf, options.timeZone, log);
  } finally {
    db.close();
  }
}

/** The usage of this machine and each ssh machine, merged into the cache of days. */
async function collectUsage(
  options: CollectOptions,
  deps: CollectDeps,
  asOf: string,
  today: string,
): Promise<UsageStats> {
  const reads: MachineRead[] = [];
  const local = path.join(options.t3Home, summaryFile);
  if (existsSync(local)) {
    reads.push(Usage.readUsageSummary(await Bun.file(local).text(), options.label));
  } else {
    const hostFile = path.join(options.t3Home, 'usage-host-id');
    const stored = existsSync(hostFile) ? await Bun.file(hostFile).text() : options.label;
    const hostId = stored.trim();
    deps.log(`No T3 Code usage summary at ${local}. Counting the session logs of this machine.`);
    reads.push(
      await RawLogs.readRawLogs(options.home, hostId, options.label, options.timeZone, today),
    );
  }
  for (const machine of options.ssh) {
    try {
      reads.push(
        Usage.readUsageSummary(
          await deps.sshRead(machine.host, `~/.t3/${summaryFile}`),
          machine.label,
        ),
      );
    } catch (error) {
      deps.log(
        `Could not read the usage of ${machine.label} (${machine.host}): ${String(error)}. Its days stay as the cache keeps them.`,
      );
    }
  }
  Usage.checkDistinctHosts(reads);
  const cacheFile = path.join(options.cacheDir, 'usage-days.json');
  const cache = Usage.mergedUsage(
    Usage.usageCacheOf(await readJson<unknown>(cacheFile, null)),
    reads,
  );
  await Bun.write(cacheFile, JSON.stringify(cache));
  return Usage.usageStatsOf(cache, asOf, today);
}

/** The GitHub attribution, through the cache of complete months. */
async function collectGithub(
  options: CollectOptions,
  deps: CollectDeps,
  asOf: string,
): Promise<GithubStats> {
  const login = options.githubLogin || (await deps.githubLogin());
  const cacheFile = path.join(options.cacheDir, 'github.json');
  const { stats, cache } = await Github.readGithub(
    deps.search,
    login,
    asOf,
    await readJson<GithubCache>(cacheFile, Github.emptyGithubCache),
  );
  await Bun.write(cacheFile, JSON.stringify(cache));
  return stats;
}

const sources = ['github', 't3', 'usage'] as const;

/** The source a problem of the check names first, such as `t3` for `t3.agents[0].lastUse …`. */
const sourceOf = (problem: string, document: AgentStatsDocument) =>
  sources.find((name) => problem.startsWith(`${name}.`) && document[name] !== null);

/**
 * The document with each source the studio would refuse left out, so one bad
 * source never stops the others. Each source left out joins `failed`.
 */
function checkedDocument(
  document: AgentStatsDocument,
  failed: string[],
  deps: Pick<CollectDeps, 'now' | 'log'>,
): AgentStatsDocument {
  const left = new Set<(typeof sources)[number]>();
  const without = (): AgentStatsDocument => ({
    version: 1,
    asOf: document.asOf,
    github: left.has('github') ? null : document.github,
    t3: left.has('t3') ? null : document.t3,
    usage: left.has('usage') ? null : document.usage,
  });
  for (let round = 0; round <= sources.length; round += 1) {
    const checked = without();
    const read = readAgentStats(structuredClone(checked), deps.now());
    if (!('problem' in read)) {
      return checked;
    }
    const source = sourceOf(read.problem, checked);
    if (!source) {
      throw new Error(`The collector wrote a document the studio would refuse: ${read.problem}`);
    }
    deps.log(`The ${source} source is left out, since the studio would refuse it: ${read.problem}`);
    failed.push(source);
    left.add(source);
  }
  return without();
}

/**
 * The document of today. A source that fails is left out (`null`), its
 * problem is logged, and `failed` names it: the studio then keeps that
 * source from the last upload. The document passes the server's own check
 * before it leaves this function.
 */
export async function collect(
  options: CollectOptions,
  deps: CollectDeps,
): Promise<{ readonly document: AgentStatsDocument; readonly failed: ReadonlyArray<string> }> {
  mkdirSync(options.cacheDir, { recursive: true });
  const asOf = new Date(deps.now()).toISOString();
  const local = T3Runs.dayIn(deps.now(), options.timeZone);
  const today = local < asOf.slice(0, 10) ? local : asOf.slice(0, 10);
  const failed: string[] = [];
  async function attempt<T>(
    name: 'github' | 't3' | 'usage',
    run: () => Promise<T> | T,
  ): Promise<T | null> {
    if (options.skip.has(name)) {
      return null;
    }
    try {
      return await run();
    } catch (error) {
      failed.push(name);
      deps.log(
        `The ${name} source failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }
  const document: AgentStatsDocument = {
    version: 1,
    asOf,
    t3: await attempt('t3', () => collectT3(options, asOf)),
    usage: await attempt('usage', () => collectUsage(options, deps, asOf, today)),
    github: await attempt('github', () => collectGithub(options, deps, asOf)),
  };
  return { document: checkedDocument(document, failed, deps), failed };
}

/** Sends the document to the studio with the service token, and gives the answer's status and reason. */
export async function upload(
  document: AgentStatsDocument,
  api: string,
  env: Readonly<Record<string, string | undefined>>,
  send: typeof fetch = fetch,
): Promise<{ readonly status: number; readonly body: string }> {
  const id = env['CF_ACCESS_CLIENT_ID'] ?? '';
  const secret = env['CF_ACCESS_CLIENT_SECRET'] ?? '';
  if (id === '' || secret === '') {
    throw new Error(
      'CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET are not set. Run the collector through op-env-run, or pass --dry-run.',
    );
  }
  const response = await send(new URL('/studio/agent-stats', api), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'CF-Access-Client-Id': id,
      'CF-Access-Client-Secret': secret,
    },
    body: JSON.stringify(document),
    redirect: 'manual',
  });
  return { status: response.status, body: await response.text() };
}

async function runCommand(command: ReadonlyArray<string>): Promise<string> {
  const child = Bun.spawn([...command], { stdout: 'pipe', stderr: 'pipe' });
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  if (code !== 0) {
    throw new Error(`${command[0] ?? ''} exited ${String(code)}: ${err.trim()}`);
  }
  return out;
}

if (import.meta.main) {
  const { values } = parseArgs({
    args: Bun.argv.slice(2),
    options: {
      'dry-run': { type: 'boolean', default: false },
      api: { type: 'string', default: 'https://eggers.dev' },
      label: { type: 'string', default: 'This machine' },
      ssh: { type: 'string', multiple: true, default: [] },
      't3-home': { type: 'string', default: path.join(homedir(), '.t3') },
      cache: {
        type: 'string',
        default: path.join(
          process.env['XDG_CACHE_HOME'] ?? path.join(homedir(), '.cache'),
          'eggers-dev/agent-stats',
        ),
      },
      'time-zone': { type: 'string', default: Intl.DateTimeFormat().resolvedOptions().timeZone },
      skip: { type: 'string', multiple: true, default: [] },
      'github-login': { type: 'string', default: '' },
    },
  });
  const skip = new Set(
    values.skip.filter((name): name is 'github' | 't3' | 'usage' =>
      ['github', 't3', 'usage'].includes(name),
    ),
  );
  const { document, failed } = await collect(
    {
      t3Home: values['t3-home'],
      home: homedir(),
      label: values.label,
      ssh: sshMachines(values.ssh),
      cacheDir: values.cache,
      timeZone: values['time-zone'],
      skip,
      githubLogin: values['github-login'],
    },
    {
      now: Date.now,
      search: Github.paced(Github.ghSearch, { now: Date.now, sleep: (ms) => Bun.sleep(ms) }),
      sshRead: (host, file) =>
        runCommand(['ssh', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', host, `cat ${file}`]),
      githubLogin: async () => {
        const login = await runCommand(['gh', 'api', 'user', '--jq', '.login']);
        return login.trim();
      },
      log,
    },
  );
  if (values['dry-run']) {
    process.stdout.write(`${JSON.stringify(document, null, 2)}\n`);
  } else {
    const answer = await upload(document, values.api, process.env);
    log(`The studio answered ${String(answer.status)}: ${answer.body.slice(0, 300)}`);
    if (answer.status !== 200) {
      process.exit(1);
    }
  }
  if (failed.length > 0) {
    log(`Left out: ${failed.join(', ')}. The studio keeps them from the last upload.`);
    process.exit(1);
  }
}
