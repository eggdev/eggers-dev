import { gunzipSync } from 'node:zlib';

import * as JobCatalogParts from '@tools/job-catalog-parts';
import type { Candidate, Checked, IndexBlock } from '@tools/job-catalog-parts';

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

function get(url: string, headers: Record<string, string> = {}) {
  return fetch(url, { headers: { 'user-agent': userAgent, ...headers }, redirect: 'manual' });
}

/** The newest crawls, from `index.commoncrawl.org/collinfo.json`, which its robots.txt allows. */
async function latestCrawls(count: number): Promise<string[]> {
  const response = await get('https://index.commoncrawl.org/collinfo.json');
  const list = (await response.json()) as { id: string }[];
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
async function linesOf(url: string): Promise<string[]> {
  const response = await get(url);
  if (!response.ok || !response.body) {
    throw new Error(`${url} answered ${response.status}.`);
  }
  const lines: string[] = [];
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
function candidatesOfBlock(crawl: string, block: IndexBlock): Promise<Candidate[]> {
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
        const found = JobCatalogParts.urlOfCdxLine(line);
        return found ? JobCatalogParts.candidateOf(found) : undefined;
      })
      .filter((item): item is Candidate => item !== undefined);
  });
}

/** Every candidate of the crawls, each once. */
async function candidatesOf(crawls: ReadonlyArray<string>, log: (line: string) => void) {
  const found = new Map<string, Candidate>();
  for (const crawl of crawls) {
    const list = await cached(`${crawl}-blocks`, async () =>
      JobCatalogParts.blocksAmong(
        await retrying(() => linesOf(`${data}/cc-index/collections/${crawl}/indexes/cluster.idx`)),
      ),
    );
    log(`${crawl}: ${list.length} blocks of the index hold board URLs.`);
    for (const [index, block] of list.entries()) {
      const name = `${crawl}-${block.file}-${block.offset}`;
      for (const candidate of await cached(name, () => candidatesOfBlock(crawl, block))) {
        const key = JobCatalogParts.candidateKey(candidate);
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
    const response = await fetch(JobCatalogParts.checkUrl(candidate), {
      headers: { 'user-agent': userAgent, accept: 'application/json' },
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      return undefined;
    }
    const body = await response.text();
    return body.length > 10_000_000
      ? undefined
      : JobCatalogParts.checkedOf(candidate, JSON.parse(body));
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
  const results: R[] = [];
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
  const boards = JobCatalogParts.entriesOf(checked);
  await Bun.write(output, JobCatalogParts.catalogFileOf(crawls, checkedAt, boards));
  log(`${checked.length} boards answered; ${boards.length} with postings went into ${output}.`);
}

if (import.meta.main) {
  await main();
}
