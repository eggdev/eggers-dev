import { companiesTextOf } from '@repo/jobs/service/companies';
import type { Company, OtherAts } from '@repo/jobs/service/companies';
import { candidateKey } from '@tools/job-catalog-parts';
import type { Candidate } from '@tools/job-catalog-parts';

/*
 * The parts of the refresh of the company list that need no network: the
 * company pages of the sitemap, the name and website of a page, the job
 * boards that a page links to, the board names worth a guess, whether a
 * board's answer is the company's, and the file. `company-list.ts` runs them.
 */

/** The slugs of the company pages that a sitemap lists, `/company/<slug>`, each once. */
export function companySlugsOf(sitemap: string): Array<string> {
  const slugs = new Set<string>();
  for (const match of sitemap.matchAll(
    /<loc>\s*https?:\/\/[^/<]+\/company\/([^/<?#\s]+)\s*<\/loc>/giu,
  )) {
    const slug = decodeURIComponent(match[1] ?? '');
    if (/^[a-z0-9][a-z0-9-]*$/u.test(slug)) {
      slugs.add(slug);
    }
  }
  return [...slugs];
}

/** What the script keeps of a company page: only the name and the website. */
export type CompanyPage = { readonly name: string; readonly website: string };

const entities: Record<string, string> = {
  '&amp;': '&',
  '&quot;': '"',
  '&#39;': "'",
  '&#x27;': "'",
  '&apos;': "'",
  '&lt;': '<',
  '&gt;': '>',
  '&nbsp;': ' ',
};

/** Text with its HTML entities turned back into characters, and its spaces made one. */
export function textOf(html: string): string {
  return html
    .replaceAll(/<!--.*?-->/gsu, '')
    .replaceAll(/<[^>]+>/gu, '')
    .replaceAll(/&(?:amp|quot|#39|#x27|apos|lt|gt|nbsp);/gu, (entity) => entities[entity] ?? entity)
    .replaceAll(/\s+/gu, ' ')
    .trim();
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/**
 * The name and website of a company page: the Organization of its JSON-LD,
 * or else its heading and its Website link. Nothing else of the page is
 * read, by the rule of the source.
 */
export function companyPageOf(html: string): CompanyPage {
  for (const match of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>(.*?)<\/script>/gsu)) {
    try {
      const parsed: unknown = JSON.parse(match[1] ?? '');
      if (isRecord(parsed) && parsed['@type'] === 'Organization') {
        const name = typeof parsed.name === 'string' ? parsed.name.trim() : '';
        const website = typeof parsed.url === 'string' ? parsed.url.trim() : '';
        if (name !== '') {
          return { name, website };
        }
      }
    } catch {
      // A block that is not JSON is not the Organization.
    }
  }
  const heading = /<h1[^>]*>(.*?)<\/h1>/su.exec(html)?.[1] ?? '';
  const website = /<dt>\s*Website\s*<\/dt>\s*<dd>\s*<a[^>]*href="([^"]+)"/su.exec(html)?.[1] ?? '';
  return { name: textOf(heading), website: textOf(website) };
}

/** The host of a website, in lower case and without `www.`, or ''. */
export function domainOf(website: string): string {
  const trimmed = website.trim();
  if (trimmed === '') {
    return '';
  }
  try {
    const url = new URL(/^https?:\/\//iu.test(trimmed) ? trimmed : `https://${trimmed}`);
    return url.hostname.toLowerCase().replace(/^www\./u, '');
  } catch {
    return '';
  }
}

/** A name or board name in a normal form: lower case letters and digits only. */
export const normal = (text: string) =>
  text
    .normalize('NFKD')
    .toLowerCase()
    .replaceAll(/[^a-z0-9]/gu, '');

/** Legal words that a company name may end with and a board name leaves out. */
const legalWords = new Set([
  'inc',
  'llc',
  'ltd',
  'corp',
  'corporation',
  'co',
  'gmbh',
  'plc',
  'the',
]);

/** The words of a name, lower case, with `&` as "and" and legal words left out. */
function wordsOf(name: string): Array<string> {
  return name
    .normalize('NFKD')
    .toLowerCase()
    .replaceAll('&', ' and ')
    .split(/[^a-z0-9]+/u)
    .filter((word) => word !== '' && !legalWords.has(word));
}

/**
 * The label of a domain that names the company, the one before its public
 * suffix: `twosigma` of `twosigma.com`, `google` of `careers.google.com`,
 * `deepmind` of `deepmind.google`, `acme` of `acme.co.uk`.
 */
export function domainLabelOf(domain: string): string {
  const labels = domain.split('.').filter(Boolean);
  const second = labels.at(-2) ?? '';
  const twoPartSuffix =
    labels.length >= 3 &&
    /^(?:co|com|org|net|ac)$/u.test(second) &&
    (labels.at(-1) ?? '').length === 2;
  if (twoPartSuffix) {
    return labels.at(-3) ?? '';
  }
  return labels.length >= 2 ? second : (labels[0] ?? '');
}

/** The company as the resolve step takes it: its slug, name and domain. */
export type Subject = { readonly slug: string; readonly name: string; readonly domain: string };

/** The forms of a company's name that a board name may be: its whole name, its slug and its domain label. */
function keysOf(subject: Subject): Set<string> {
  const keys = [
    wordsOf(subject.name).join(''),
    normal(subject.slug),
    normal(domainLabelOf(subject.domain)),
  ];
  return new Set(keys.filter((key) => key.length >= 2));
}

/** Whether a board name or address holds a form of the company's name, as `optiverus` holds `optiver`. */
export function relates(subject: Subject, text: string): boolean {
  const target = normal(text);
  return [...keysOf(subject)].some((key) => key.length >= 3 && target.includes(key));
}

/**
 * The board names worth a guess, most likely first, each once: the slug,
 * the name as one word and with dashes, and the first label of the domain.
 */
export function guessesOf(subject: Subject, most = 5): Array<string> {
  const words = wordsOf(subject.name);
  const found = [
    subject.slug.replaceAll('-', ''),
    words.join(''),
    domainLabelOf(subject.domain).replaceAll('-', ''),
    subject.slug,
    words.join('-'),
  ];
  const seen = new Set<string>();
  const guesses: Array<string> = [];
  for (const guess of found) {
    if (/^[a-z0-9][a-z0-9-]{1,59}$/u.test(guess) && !seen.has(guess)) {
      seen.add(guess);
      guesses.push(guess);
    }
  }
  return guesses.slice(0, most);
}

/** A board of the catalog as the match reads it. */
export type CatalogBoardRow = { readonly candidate: Candidate; readonly company: string };

/**
 * The boards of the catalog whose board name or company name, in normal
 * form, is the company's name, slug or domain label. A board name that only
 * holds the company's name, such as `acmeinsurance` for Acme, is no match.
 */
export function catalogMatchesOf(
  subject: Subject,
  catalog: ReadonlyArray<CatalogBoardRow>,
): Array<Candidate> {
  const keys = keysOf(subject);
  const matches = new Map<string, Candidate>();
  for (const row of catalog) {
    if (keys.has(normal(row.candidate.name)) || keys.has(wordsOf(row.company).join(''))) {
      matches.set(candidateKey(row.candidate), row.candidate);
    }
  }
  return [...matches.values()];
}

/** Whether a text names the company as a word: its name, or its domain. */
function mentions(text: string, subject: Subject): boolean {
  const lower = text.toLowerCase();
  if (subject.domain !== '' && lower.includes(subject.domain)) {
    return true;
  }
  const name = wordsOf(subject.name).join(' ');
  if (name.length < 3) {
    return false;
  }
  const pattern = new RegExp(
    `(?:^|[^a-z0-9])${name.replaceAll(' ', '[^a-z0-9]?')}(?:$|[^a-z0-9])`,
    'u',
  );
  return pattern.test(lower.normalize('NFKD'));
}

/** The postings of a board's answer: Lever's array, or the `jobs` of Greenhouse and Ashby. */
function jobsOf(json: unknown): Array<unknown> {
  if (Array.isArray(json)) {
    return json;
  }
  return isRecord(json) && Array.isArray(json.jobs) ? json.jobs : [];
}

const urlHost = (value: unknown) => (typeof value === 'string' ? domainOf(value) : '');

/**
 * Whether the answer of a board's API is the company's board, so that two
 * companies with one name are not taken for each other.
 *
 * - A posting address on the company's own domain is enough.
 * - Greenhouse names the company; that name must be the company's name.
 * - Lever and Ashby give no company name. The board name must be the
 *   company's whole name, slug or domain label, and a posting must name the
 *   company. A board with no posting cannot show it, so it is not taken.
 */
export function confirms(subject: Subject, candidate: Candidate, json: unknown): boolean {
  const listed = jobsOf(json)
    .filter(isRecord)
    .filter((job) => job.isListed !== false);
  const onDomain = listed.some((job) =>
    ['absolute_url', 'hostedUrl', 'applyUrl', 'jobUrl'].some((field) => {
      const host = urlHost(job[field]);
      return (
        subject.domain !== '' && (host === subject.domain || host.endsWith(`.${subject.domain}`))
      );
    }),
  );
  if (onDomain) {
    return true;
  }
  if (candidate.provider === 'greenhouse') {
    const company = listed
      .map((job) => (typeof job.company_name === 'string' ? job.company_name : ''))
      .find((name) => name.trim() !== '');
    return company !== undefined && wordsOf(company).join('') === wordsOf(subject.name).join('');
  }
  if (!keysOf(subject).has(normal(candidate.name))) {
    return false;
  }
  return listed
    .slice(0, 5)
    .some((job) =>
      ['descriptionPlain', 'additionalPlain', 'openingPlain', 'descriptionBodyPlain'].some(
        (field) => typeof job[field] === 'string' && mentions(job[field], subject),
      ),
    );
}

/** How a board was found, best first. */
export type Origin = 'site' | 'catalog' | 'guess';

/** Everything the script learned about one company, as it keeps it between runs. */
export type Resolved = {
  readonly board?: { readonly candidate: Candidate; readonly origin: Origin };
  readonly otherAts?: { readonly provider: OtherAts; readonly url: string };
  readonly careers: string;
};

/** The line of the file for a company and what the script learned. */
export function companyOf(page: CompanyPage, resolved: Resolved): Company {
  const base = {
    name: page.name.replaceAll(/[\t\n]/gu, ' ').trim(),
    domain: domainOf(page.website),
    careers: resolved.careers,
  };
  if (resolved.board) {
    return {
      ...base,
      status: 'board',
      provider: resolved.board.candidate.provider,
      board: resolved.board.candidate.name,
    };
  }
  if (resolved.otherAts) {
    return {
      ...base,
      status: 'other-ats',
      provider: resolved.otherAts.provider,
      url: resolved.otherAts.url,
    };
  }
  return { ...base, status: resolved.careers === '' ? 'not-found' : 'careers-page' };
}

/** The whole file, with where its entries come from and the rule of its source. */
export function companyFileOf(builtAt: string, companies: ReadonlyArray<Company>): string {
  const sorted = companies.toSorted((a, b) =>
    a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }),
  );
  return companiesTextOf(
    [
      'Tech companies, with their website, careers page and job board. Nothing reads this file yet.',
      'Each line is: name, domain, status, provider, board, careers URL, separated by tabs. An unknown field is empty.',
      'Status: board = a Greenhouse, Lever or Ashby board the studio can read, named in the board column.',
      '        other-ats = a job board of another provider, whose address is in the board column.',
      '        careers-page = a careers page with no known job board. not-found = neither.',
      'tools/company-list.ts writes this file. Do not edit it by hand.',
      'Source of the companies: the company pages of the sitemap of swetierlist.com, a crowd-voted ranking site that publishes no license.',
      'Rule: only facts are taken from it, the company name and its website. Its ranks, tiers, votes and every other field it compiled are not stored or shown.',
      'Its /api/ and /ph/ paths, which its robots.txt disallows, are never called. Pages were fetched one at a time, at least a second apart.',
      `Each board was confirmed with one request to its provider's public posting API on ${builtAt}. Careers pages come from each company's own site.`,
      'The compiled list is part of this repository and under its license.',
    ],
    sorted,
  );
}

/** The counts of the file by status and by provider, for the log and the pull request. */
export function countsOf(companies: ReadonlyArray<Company>): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const company of companies) {
    counts[company.status] = (counts[company.status] ?? 0) + 1;
    if (company.status === 'board' || company.status === 'other-ats') {
      const key = `${company.status}:${company.provider}`;
      counts[key] = (counts[key] ?? 0) + 1;
    }
  }
  return counts;
}
