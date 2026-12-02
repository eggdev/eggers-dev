import { gunzipSync } from 'node:zlib';

import { boardOf } from '@repo/jobs/contract/boards';
import type { Provider } from '@repo/jobs/contract/boards';
import { catalogCapacity } from '@repo/jobs/contract/sources';
import { catalogTextOf } from '@repo/jobs/service/catalog';
import type { CatalogEntry } from '@repo/jobs/service/catalog';

/**
 * Refreshes the board catalog, `packages/jobs/service/catalog.txt`: the
 * companies whose public job boards on Greenhouse, Lever or Ashby the studio
 * reads once a day, past the companies the owner watches.
 *
 * 1. It reads the URL index of the latest Common Crawl crawls from
 *    `data.commoncrawl.org`, whose robots.txt says "you are welcome to download
 *    our data via https". It does not use `index.commoncrawl.org`, whose
 *    robots.txt disallows its query API. It fetches `cluster.idx`, then only
 *    the blocks of the index whose URLs are on the board hosts, by range.
 * 2. Each URL on a board host names a board: `job-boards.greenhouse.io/<name>`,
 *    `jobs.lever.co/<name>`, `jobs.ashbyhq.com/<name>`, or the API address of
 *    one. Lever's EU host is left out: a job's key does not hold the host.
 * 3. It checks each board with one request to the public API that the studio
 *    reads, 4 at once, and Lever one a second, as its robots.txt asks. A board
 *    that answers no posting, or does not answer, is dropped.
 * 4. It keeps the boards with the most postings, up to what the daily read
 *    holds, and writes the file with its sources and license.
 *
 * Run: `mise exec -- bun tools/job-catalog.ts [--crawls CC-MAIN-2026-47,...]`.
 * It takes about half an hour. Nothing here runs in a test or in a Worker.
 */

const data = 'https://data.commoncrawl.org';
const userAgent = 'job-board-catalog/1.0';
const output = 'packages/jobs/service/catalog.txt';
/** Where a run keeps what it downloaded, so a run that stops goes on where it was. Git ignores it. */
const cache = 'node_modules/.cache/job-catalog';

/** The cached value of `name`, or what `make` gives, kept for the next run. */
async function cached<T>(name: string, make: () => Promise<T>): Promise<T> {
  const file = Bun.file(`${cache}/${name}.json`);
  if (await file.exists()) {
    return (await file.json()) as T;
  }
  const value = await make();
  await Bun.write(file, JSON.stringify(value));
  return value;
}

/** The SURT prefixes of the board hosts in the Common Crawl index, which sorts URLs by them. */
export const surtPrefixes = [
  'co,lever,api)/v0/postings/',
  'co,lever,jobs)/',
  'com,ashbyhq,api)/posting-api/job-board/',
  'com,ashbyhq,jobs)/',
  'io,greenhouse,boards)/',
  'io,greenhouse,boards-api)/v1/boards/',
  'io,greenhouse,job-boards)/',
] as const;

/** One block of the index: its file, its byte range and the key of its first URL. */
export type IndexBlock = {
  readonly key: string;
  readonly file: string;
  readonly offset: number;
  readonly length: number;
};

/** A line of `cluster.idx`: `<SURT> <time>\t<file>\t<offset>\t<length>\t<number>`. */
export function blockOf(line: string): IndexBlock | undefined {
  const [head = '', file = '', offset = '', length = ''] = line.split('\t');
  const key = head.split(' ')[0] ?? '';
  if (key === '' || file === '' || !/^\d+$/u.test(offset) || !/^\d+$/u.test(length)) {
    return undefined;
  }
  return { key, file, offset: Number(offset), length: Number(length) };
}

/**
 * Whether a block may hold a URL under one of the prefixes. A block holds
 * the keys from its own key up to the key of the next block.
 */
export function mayHold(block: IndexBlock, nextKey: string | undefined, prefixes = surtPrefixes) {
  return prefixes.some(
    (prefix) => block.key < `${prefix}￿` && (nextKey === undefined || nextKey > prefix),
  );
}

/** The blocks of an index, in order, that may hold a URL under the prefixes. */
export function blocksAmong(lines: Iterable<string>, prefixes = surtPrefixes) {
  const kept: Array<IndexBlock> = [];
  let previous: IndexBlock | undefined;
  for (const line of lines) {
    const block = blockOf(line);
    if (!block) {
      continue;
    }
    if (previous && mayHold(previous, block.key, prefixes)) {
      kept.push(previous);
    }
    previous = block;
  }
  if (previous && mayHold(previous, undefined, prefixes)) {
    kept.push(previous);
  }
  return kept;
}

/** A board as the catalog names it: its provider and its name. */
export type Candidate = { readonly provider: Provider; readonly name: string };

const apiPaths: ReadonlyArray<{ readonly pattern: RegExp; readonly provider: Provider }> = [
  {
    pattern: /^https?:\/\/boards-api\.greenhouse\.io\/v1\/boards\/([^/?#]+)/iu,
    provider: 'greenhouse',
  },
  { pattern: /^https?:\/\/api\.lever\.co\/v0\/postings\/([^/?#]+)/iu, provider: 'lever' },
  {
    pattern: /^https?:\/\/api\.ashbyhq\.com\/posting-api\/job-board\/([^/?#]+)/iu,
    provider: 'ashby',
  },
];

/** Names that a board path holds that are not boards. */
const notBoards = new Set([
  'embed',
  'api',
  'v1',
  'jobs',
  'job',
  'apply',
  'robots.txt',
  'favicon.ico',
]);

/** The board that a URL of the index names, or undefined. Greenhouse and Lever names are lower case. */
export function candidateOf(url: string): Candidate | undefined {
  let found: Candidate | undefined;
  for (const { pattern, provider } of apiPaths) {
    const name = pattern.exec(url)?.[1];
    if (name) {
      found = { provider, name: decodeURIComponent(name) };
    }
  }
  if (!found) {
    const board = boardOf(url);
    if (!board || board.eu) {
      return undefined;
    }
    found = { provider: board.provider, name: board.name };
  }
  const name = found.provider === 'ashby' ? found.name : found.name.toLowerCase();
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/u.test(name) || notBoards.has(name.toLowerCase())) {
    return undefined;
  }
  return { provider: found.provider, name };
}

/** The URL of one line of a CDX block: `<SURT> <time> <JSON>`, with a `url` field. */
export function urlOfCdxLine(line: string): string | undefined {
  const start = line.indexOf('{');
  if (start === -1) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(line.slice(start)) as { url?: unknown };
    return typeof parsed.url === 'string' ? parsed.url : undefined;
  } catch {
    return undefined;
  }
}

/** The key that makes two spellings of a board one: its provider and its name in lower case. */
export const candidateKey = (candidate: Candidate) =>
  `${candidate.provider}:${candidate.name.toLowerCase()}`;

/**
 * A company name from a board name, when the API gives none: words split at
 * dashes, dots and underscores, each with a capital, such as "acme-labs" as
 * "Acme Labs".
 */
export function nameOfBoard(name: string): string {
  return name
    .split(/[-._]+/u)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** What the check of one board found: how many postings, and the company name when the API gives one. */
export type Checked = { readonly postings: number; readonly company: string };

/** The address that checks a board: the smallest answer of the API the studio reads. */
export function checkUrl(candidate: Candidate): string {
  const name = encodeURIComponent(candidate.name);
  switch (candidate.provider) {
    case 'greenhouse': {
      return `https://boards-api.greenhouse.io/v1/boards/${name}/jobs`;
    }
    case 'lever': {
      return `https://api.lever.co/v0/postings/${name}?mode=json&limit=1`;
    }
    case 'ashby': {
      return `https://api.ashbyhq.com/posting-api/job-board/${name}`;
    }
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** What the answer of a check says, or undefined when it is not the shape of its API. */
export function checkedOf(candidate: Candidate, json: unknown): Checked | undefined {
  const fallback = nameOfBoard(candidate.name);
  if (candidate.provider === 'lever') {
    return Array.isArray(json) ? { postings: json.length, company: fallback } : undefined;
  }
  const jobs: Array<unknown> | undefined =
    isRecord(json) && Array.isArray(json.jobs) ? json.jobs : undefined;
  if (!jobs) {
    return undefined;
  }
  if (candidate.provider === 'ashby') {
    const listed = jobs.filter((job) => !isRecord(job) || job.isListed !== false);
    return { postings: listed.length, company: fallback };
  }
  const named = jobs
    .map((job) =>
      isRecord(job) && typeof job.company_name === 'string' ? job.company_name.trim() : '',
    )
    .find((name) => name !== '');
  return { postings: jobs.length, company: named || fallback };
}

/**
 * The entries of the catalog: the boards with at least one posting, the most
 * postings first, up to `capacity`, then in order of their keys.
 */
export function entriesOf(
  checked: ReadonlyArray<{ readonly candidate: Candidate; readonly result: Checked }>,
  capacity = catalogCapacity,
): Array<CatalogEntry> {
  return checked
    .filter((item) => item.result.postings > 0)
    .toSorted((a, b) => b.result.postings - a.result.postings)
    .slice(0, capacity)
    .map((item): CatalogEntry => [
      item.candidate.provider,
      item.candidate.name,
      item.result.company.slice(0, 120),
    ])
    .toSorted((a, b) =>
      `${a[0]}:${a[1].toLowerCase()}`.localeCompare(`${b[0]}:${b[1].toLowerCase()}`),
    );
}

/** The whole file, with where its entries come from and under what terms. */
export function catalogFileOf(
  crawls: ReadonlyArray<string>,
  checkedAt: string,
  boards: ReadonlyArray<CatalogEntry>,
): string {
  return catalogTextOf(
    [
      'Public job boards on Greenhouse, Lever and Ashby that the studio reads once a day.',
      'Each line is: provider, board name, company name, separated by tabs.',
      'tools/job-catalog.ts writes this file. Do not edit it by hand.',
      `Source: the board URLs of the Common Crawl URL index (${crawls.join(', ')}), downloaded from data.commoncrawl.org.`,
      `Each board was checked with one request to its provider's public posting API on ${checkedAt}; boards with no posting were dropped.`,
      'Greenhouse gives the company name. For Lever and Ashby it is made from the board name.',
      'License: the Common Crawl index is used under the Common Crawl Terms of Use, https://commoncrawl.org/terms-of-use.',
      'The entries are facts that the providers publish for anyone to read; Lever says published postings "may be scraped by third parties".',
      'The compiled list is part of this repository and under its license.',
    ],
    boards,
  );
}

function get(url: string, headers: Record<string, string> = {}) {
  return fetch(url, { headers: { 'user-agent': userAgent, ...headers }, redirect: 'manual' });
}

/** The newest crawls, from `index.commoncrawl.org/collinfo.json`, which its robots.txt allows. */
async function latestCrawls(count: number): Promise<Array<string>> {
  const response = await get('https://index.commoncrawl.org/collinfo.json');
  const list = (await response.json()) as Array<{ id: string }>;
  return list.slice(0, count).map((item) => item.id);
}

/**
 * Runs `work` until it succeeds, 12 times at most. The bucket answers 503, or
 * drops the connection, when it is busy, and asks for a slower pace.
 */
async function retrying<T>(work: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      if (attempt >= 12) {
        throw error;
      }
      await Bun.sleep(Math.min(5000 * attempt, 60_000));
    }
  }
}

/** The lines of a large text file, read as a stream. */
async function linesOf(url: string): Promise<Array<string>> {
  const response = await get(url);
  if (!response.ok || !response.body) {
    throw new Error(`${url} answered ${response.status}.`);
  }
  const lines: Array<string> = [];
  let rest = '';
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    const text = rest + chunk;
    const parts = text.split('\n');
    rest = parts.pop() ?? '';
    lines.push(...parts);
  }
  if (rest) {
    lines.push(rest);
  }
  return lines;
}

/** The candidates of one block of the index. */
function candidatesOfBlock(crawl: string, block: IndexBlock): Promise<Array<Candidate>> {
  const url = `${data}/cc-index/collections/${crawl}/indexes/${block.file}`;
  const end = block.offset + block.length - 1;
  return retrying(async () => {
    const response = await get(url, { range: `bytes=${block.offset}-${end}` });
    if (response.status !== 206) {
      throw new Error(`${url} ${block.offset}: answered ${response.status}.`);
    }
    const text = gunzipSync(new Uint8Array(await response.arrayBuffer())).toString('utf-8');
    return text
      .split('\n')
      .map((line) => {
        const found = urlOfCdxLine(line);
        return found ? candidateOf(found) : undefined;
      })
      .filter((item): item is Candidate => item !== undefined);
  });
}

/** Every candidate of the crawls, each once. */
async function candidatesOf(crawls: ReadonlyArray<string>, log: (line: string) => void) {
  const found = new Map<string, Candidate>();
  for (const crawl of crawls) {
    const list = await cached(`${crawl}-blocks`, async () =>
      blocksAmong(
        await retrying(() => linesOf(`${data}/cc-index/collections/${crawl}/indexes/cluster.idx`)),
      ),
    );
    log(`${crawl}: ${list.length} blocks of the index hold board URLs.`);
    for (const [index, block] of list.entries()) {
      const name = `${crawl}-${block.file}-${block.offset}`;
      for (const candidate of await cached(name, () => candidatesOfBlock(crawl, block))) {
        const key = candidateKey(candidate);
        if (!found.has(key)) {
          found.set(key, candidate);
        }
      }
      // A short pause between blocks keeps the pace gentle on the bucket.
      await Bun.sleep(250);
      if ((index + 1) % 25 === 0) {
        log(`${crawl}: ${index + 1} of ${list.length} blocks, ${found.size} boards so far.`);
      }
    }
  }
  return [...found.values()];
}

/** Checks one board: one request, 10 seconds, no redirect, and no answer past 10 MB. */
async function check(candidate: Candidate): Promise<Checked | undefined> {
  try {
    const response = await fetch(checkUrl(candidate), {
      headers: { 'user-agent': userAgent, accept: 'application/json' },
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      return undefined;
    }
    const body = await response.text();
    return body.length > 10_000_000 ? undefined : checkedOf(candidate, JSON.parse(body));
  } catch {
    return undefined;
  }
}

/** Runs `work` over `items`, `atOnce` at a time, waiting `gap` milliseconds after each. */
async function lane<T, R>(
  items: ReadonlyArray<T>,
  atOnce: number,
  gap: number,
  work: (item: T) => Promise<R>,
) {
  const results: Array<R> = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const item = items[next];
      next += 1;
      if (item !== undefined) {
        results.push(await work(item));
        if (gap > 0) {
          await Bun.sleep(gap);
        }
      }
    }
  };
  await Promise.all(Array.from({ length: atOnce }, worker));
  return results;
}

const log = (line: string) => console.log(line);

async function main() {
  const flag = process.argv.indexOf('--crawls');
  const crawls = flag === -1 ? await latestCrawls(6) : (process.argv[flag + 1] ?? '').split(',');
  log(`Reading the index of ${crawls.join(', ')}.`);
  const candidates = await candidatesOf(crawls, log);
  log(`${candidates.length} boards to check.`);
  let done = 0;
  const checkOne = async (candidate: Candidate) => {
    const result = await check(candidate);
    done += 1;
    if (done % 250 === 0) {
      log(`Checked ${done} of ${candidates.length}.`);
    }
    return result ? [{ candidate, result }] : [];
  };
  const lever = candidates.filter((item) => item.provider === 'lever');
  const others = candidates.filter((item) => item.provider !== 'lever');
  // Lever's robots.txt asks for a second between requests; the others share 3 at once.
  const [leverChecked, otherChecked] = await Promise.all([
    lane(lever, 1, 1000, checkOne),
    lane(others, 3, 0, checkOne),
  ]);
  const checked = [...leverChecked.flat(), ...otherChecked.flat()];
  const checkedAt = new Date().toISOString().slice(0, 10);
  const boards = entriesOf(checked);
  await Bun.write(output, catalogFileOf(crawls, checkedAt, boards));
  log(`${checked.length} boards answered; ${boards.length} with postings went into ${output}.`);
}

if (import.meta.main) {
  await main();
}
