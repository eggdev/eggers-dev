import * as Catalog from '@repo/jobs/service/catalog';
import * as CompanyListParts from '@tools/company-list-parts';
import type {
  CatalogBoardRow,
  CompanyPage,
  Origin,
  Resolved,
  Subject,
} from '@tools/company-list-parts';
import * as CompanySite from '@tools/company-site';
import * as CompanySiteParts from '@tools/company-site-parts';
import * as JobCatalogParts from '@tools/job-catalog-parts';
import type { Candidate } from '@tools/job-catalog-parts';

/**
 * Refreshes the company list, `packages/jobs/contract/companies.txt`: tech
 * companies with their website, careers page and job board for the studio directory.
 *
 * 1. It reads the company pages of the sitemap of swetierlist.com, one at a
 *    time and a little over a second apart, and keeps only the name and the
 *    website of each. It never calls `/api/` or `/ph/`, which the site's
 *    robots.txt disallows.
 * 2. For each company it reads the home page of its website, and the careers
 *    pages it links to, for a link to a job board.
 * 3. A board of Greenhouse, Lever or Ashby comes from the company's own
 *    site, else from a match in the board catalog, else from a guess of its
 *    board name. Each is confirmed with one request to the provider's public
 *    API, and a match or a guess must be the company's (`confirms`). Lever is
 *    read one request a second, as its robots.txt asks; the others 3 at once.
 * 4. Else it keeps a board of another provider, else the careers page.
 *
 * It keeps what it learned under node_modules/.cache/company-list, so a run
 * that stops goes on where it was. Delete that folder for a fresh run.
 *
 * Run: `mise exec -- bun tools/company-list.ts [--only slug,slug]`. A full run
 * takes a few hours. Nothing here runs in a test or in a Worker.
 */

const site = 'https://swetierlist.com';
const output = 'packages/jobs/contract/companies.txt';
const catalogFile = 'packages/jobs/service/catalog.txt';
const cache = 'node_modules/.cache/company-list';

const log = (line: string) => console.log(line);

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

/** Runs `work` one at a time, with `gap` milliseconds after each. */
function serial(gap: number) {
  let turn: Promise<boolean> = Promise.resolve(true);
  return async <T>(work: () => Promise<T>): Promise<T> => {
    const previous = turn;
    const { promise, resolve: release } = Promise.withResolvers<boolean>();
    turn = promise;
    await previous;
    try {
      return await work();
    } finally {
      setTimeout(() => release(true), gap);
    }
  };
}

/** Runs `work` at most `most` at a time. A finished run hands its place to the next waiting one. */
function limited(most: number) {
  let running = 0;
  const waiting: ((value: boolean) => void)[] = [];
  return async <T>(work: () => Promise<T>): Promise<T> => {
    if (running >= most) {
      const { promise, resolve: wake } = Promise.withResolvers<boolean>();
      waiting.push(wake);
      await promise;
    } else {
      running += 1;
    }
    try {
      return await work();
    } finally {
      const wake = waiting.shift();
      if (wake) {
        wake(true);
      } else {
        running -= 1;
      }
    }
  };
}

/** The ranking site, one page at a time, more than a second apart. */
const sitePace = serial(1100);
/** Lever, one request a second, as its robots.txt asks. */
const leverPace = serial(1000);
/** Greenhouse and Ashby, 3 at once. */
const boardPace = limited(3);

/** One request to the ranking site: the page's HTML, or undefined when it does not answer. */
async function fetchSitePage(path: string): Promise<string | undefined> {
  try {
    const response = await fetch(`${site}${path}`, {
      headers: { 'user-agent': CompanySite.userAgent },
      signal: AbortSignal.timeout(20_000),
    });
    return response.ok ? await response.text() : undefined;
  } catch {
    return undefined;
  }
}

/** A page of the ranking site, or undefined when it does not answer. */
async function sitePage(path: string): Promise<string | undefined> {
  if (path.startsWith('/api/') || path.startsWith('/ph/')) {
    throw new Error(`${path} is disallowed by the site's robots.txt.`);
  }
  return await sitePace(() => fetchSitePage(path));
}

/** The name and website of one company page; nothing else of the page is kept. */
function companyPage(slug: string): Promise<CompanyPage> {
  return cached(`pages/${slug}`, async () => {
    const html = await sitePage(`/company/${slug}`);
    return html ? CompanyListParts.companyPageOf(html) : { name: '', website: '' };
  });
}

/** A board's answer: its JSON, `none` when the provider has no such board, or `failed` when no answer came. */
type Answer = { readonly json: unknown } | 'none' | 'failed';

/** One request to a board's public API. A 429, a 5xx, a timeout or a dropped connection is `failed`, not `none`. */
async function fetchBoardAnswer(candidate: Candidate): Promise<Answer> {
  try {
    const response = await fetch(JobCatalogParts.checkUrl(candidate), {
      headers: { 'user-agent': CompanySite.userAgent, accept: 'application/json' },
      redirect: 'manual',
      signal: AbortSignal.timeout(30_000),
    });
    if (response.status === 429 || response.status >= 500) {
      return 'failed';
    }
    if (!response.ok) {
      return 'none';
    }
    const body = await response.text();
    if (body.length > 40_000_000) {
      return 'none';
    }
    const json: unknown = JSON.parse(body);
    return JobCatalogParts.checkedOf(candidate, json) ? { json } : 'none';
  } catch {
    return 'failed';
  }
}

/**
 * A board's answer, at the pace of its provider. A request that failed is
 * sent again after a longer wait each time, 3 times at most, as a busy API
 * asks for a slower pace.
 */
async function boardAnswer(candidate: Candidate): Promise<Answer> {
  const pace = candidate.provider === 'lever' ? leverPace : boardPace;
  for (let attempt = 1; ; attempt += 1) {
    const answer = await pace(() => fetchBoardAnswer(candidate));
    if (answer !== 'failed' || attempt >= 3) {
      return answer;
    }
    await Bun.sleep(10_000 * attempt);
  }
}

/**
 * The first candidate whose answer `accept` takes, trying them in order;
 * else `failed` when a request got no answer, so the company is tried again
 * on the next run, or undefined.
 */
async function firstOf(
  candidates: ReadonlyArray<Candidate>,
  accept: (candidate: Candidate, json: unknown) => boolean,
): Promise<Candidate | 'failed' | undefined> {
  let failed = false;
  for (const candidate of candidates) {
    const answer = await boardAnswer(candidate);
    if (answer === 'failed') {
      failed = true;
    } else if (answer !== 'none' && accept(candidate, answer.json)) {
      return candidate;
    }
  }
  return failed ? 'failed' : undefined;
}

/**
 * Everything the script learns about one company, in the order of its
 * steps. `complete` is false when a board request got no answer and no
 * board was found, so the result is not kept and the next run tries again.
 */
async function resolve(
  subject: Subject,
  catalog: ReadonlyArray<CatalogBoardRow>,
): Promise<{ readonly resolved: Resolved; readonly complete: boolean }> {
  const own = await CompanySite.siteOf(subject);
  const onSite = CompanySiteParts.siteBoardsOf(subject, own.boards);
  const rest = { careers: own.careers, ...(onSite.otherAts ? { otherAts: onSite.otherAts } : {}) };
  const done = (candidate: Candidate, origin: Origin) => ({
    resolved: { ...rest, board: { candidate, origin } },
    complete: true,
  });
  const tried = new Set<string>();
  const untried = (list: ReadonlyArray<Candidate>) =>
    list.filter((candidate) => {
      const key = JobCatalogParts.candidateKey(candidate);
      if (tried.has(key)) {
        return false;
      }
      tried.add(key);
      return true;
    });
  let failed = false;
  const first = async (
    list: ReadonlyArray<Candidate>,
    accept: (candidate: Candidate, json: unknown) => boolean,
  ) => {
    const found = await firstOf(untried(list), accept);
    failed ||= found === 'failed';
    return found === 'failed' ? undefined : found;
  };

  const check = (candidate: Candidate, json: unknown) =>
    CompanyListParts.confirms(subject, candidate, json);
  // A board that the company's own site links to, when it is trusted or confirms.
  const trusted = new Set(
    onSite.readable
      .filter((item) => item.trusted)
      .map((item) => JobCatalogParts.candidateKey(item.candidate)),
  );
  const fromSite = await first(
    onSite.readable.slice(0, 3).map((item) => item.candidate),
    (candidate, json) =>
      trusted.has(JobCatalogParts.candidateKey(candidate)) || check(candidate, json),
  );
  if (fromSite) {
    return done(fromSite, 'site');
  }
  const fromCatalog = await first(CompanyListParts.catalogMatchesOf(subject, catalog), check);
  if (fromCatalog) {
    return done(fromCatalog, 'catalog');
  }
  const guesses = CompanyListParts.guessesOf(subject);
  // Greenhouse and Ashby first, as they answer at once; then Lever, a second each.
  const quick = guesses.flatMap((name): Candidate[] => [
    { provider: 'greenhouse', name },
    { provider: 'ashby', name },
  ]);
  const fromGuess =
    (await first(quick, check)) ??
    (await first(
      guesses.map((name): Candidate => ({ provider: 'lever', name })),
      check,
    ));
  return fromGuess ? done(fromGuess, 'guess') : { resolved: rest, complete: !failed };
}

/** Runs `work` over `items`, `atOnce` at a time. */
async function eachOf<T>(
  items: ReadonlyArray<T>,
  atOnce: number,
  work: (item: T) => Promise<void>,
) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const item = items[next];
      next += 1;
      if (item !== undefined) {
        await work(item);
      }
    }
  };
  await Promise.all(Array.from({ length: atOnce }, worker));
}

async function main() {
  const flag = process.argv.indexOf('--only');
  const only = flag === -1 ? undefined : new Set((process.argv[flag + 1] ?? '').split(','));
  const sitemap = await cached('sitemap', async () => {
    const text = await sitePage('/sitemap.xml');
    if (!text) {
      throw new Error('The sitemap did not answer.');
    }
    return CompanyListParts.companySlugsOf(text);
  });
  const slugs = only ? sitemap.filter((slug) => only.has(slug)) : sitemap;
  log(`${slugs.length} company pages.`);

  const pages = new Map<string, CompanyPage>();
  for (const [index, slug] of slugs.entries()) {
    pages.set(slug, await companyPage(slug));
    if ((index + 1) % 100 === 0) {
      log(`Read ${index + 1} of ${slugs.length} company pages.`);
    }
  }

  const catalog = Catalog.catalogOf(await Bun.file(catalogFile).text()).map(
    (row): CatalogBoardRow => ({
      candidate: { provider: row.board.provider, name: row.board.name },
      company: row.company,
    }),
  );
  const named = slugs.filter((slug) => (pages.get(slug)?.name ?? '') !== '');
  let done = 0;
  const incomplete: string[] = [];
  const companies: ReturnType<typeof CompanyListParts.companyOf>[] = [];
  await eachOf(named, 8, async (slug) => {
    const page = pages.get(slug) ?? { name: '', website: '' };
    const subject = { slug, name: page.name, domain: CompanyListParts.domainOf(page.website) };
    const known = Bun.file(`${cache}/resolved/${slug}.json`);
    let resolved: Resolved;
    if (await known.exists()) {
      resolved = (await known.json()) as Resolved;
    } else {
      const result = await resolve(subject, catalog);
      ({ resolved } = result);
      if (result.complete) {
        await Bun.write(known, JSON.stringify(resolved));
      } else {
        incomplete.push(slug);
      }
    }
    companies.push(CompanyListParts.companyOf(page, resolved));
    if (only) {
      log(`${slug}: ${JSON.stringify({ ...subject, ...resolved })}`);
    }
    done += 1;
    if (done % 50 === 0) {
      log(`Resolved ${done} of ${named.length} companies.`);
    }
  });

  const builtAt = new Date().toISOString().slice(0, 10);
  if (!only) {
    await Bun.write(output, CompanyListParts.companyFileOf(builtAt, companies));
  }
  log(`${companies.length} companies${only ? '' : ` went into ${output}`}.`);
  log(JSON.stringify(CompanyListParts.countsOf(companies), null, 2));
  if (incomplete.length > 0) {
    log(
      `${incomplete.length} companies had a board request with no answer and are not kept: run again to try them. ${incomplete.join(', ')}`,
    );
  }
}

if (import.meta.main) {
  await main();
}
