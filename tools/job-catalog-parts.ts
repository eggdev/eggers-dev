import * as Boards from '@repo/jobs/contract/boards';
import type { Provider } from '@repo/jobs/contract/boards';
import * as Sources from '@repo/jobs/contract/sources';
import * as Catalog from '@repo/jobs/service/catalog';
import type { CatalogEntry } from '@repo/jobs/service/catalog';

/*
 * The parts of the refresh of the board catalog that need no network: which
 * blocks of the Common Crawl index to fetch, the board each URL names, what
 * the check of a board says, and the file. `job-catalog.ts` runs them.
 */

/** The SURT prefixes of the board hosts in the Common Crawl index, which sorts URLs by them. */
const surtPrefixes = [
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
function blockOf(line: string): IndexBlock | undefined {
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
function mayHold(block: IndexBlock, nextKey: string | undefined, prefixes = surtPrefixes) {
  return prefixes.some(
    (prefix) => block.key < `${prefix}￿` && (nextKey === undefined || nextKey > prefix),
  );
}

/** The blocks of an index, in order, that may hold a URL under the prefixes. */
export function blocksAmong(lines: Iterable<string>, prefixes = surtPrefixes) {
  const kept: IndexBlock[] = [];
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
export type Candidate = {
  readonly provider: Exclude<Provider, 'workday'>;
  readonly name: string;
};

const apiPaths: ReadonlyArray<{
  readonly pattern: RegExp;
  readonly provider: Candidate['provider'];
}> = [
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
    const board = Boards.boardOf(url);
    if (!board || board.eu || board.provider === 'workday') {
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
    const parsed: { url?: unknown } = JSON.parse(line.slice(start));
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
  const jobs: unknown[] | undefined =
    isRecord(json) && Array.isArray(json['jobs']) ? json['jobs'] : undefined;
  if (!jobs) {
    return undefined;
  }
  if (candidate.provider === 'ashby') {
    const listed = jobs.filter((job) => !isRecord(job) || job['isListed'] !== false);
    return { postings: listed.length, company: fallback };
  }
  const named = jobs
    .map((job) =>
      isRecord(job) && typeof job['company_name'] === 'string' ? job['company_name'].trim() : '',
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
  capacity = Sources.catalogCapacity,
): CatalogEntry[] {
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
  return Catalog.catalogTextOf(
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
