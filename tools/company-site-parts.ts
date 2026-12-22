import type { OtherAts } from '@repo/jobs/contract/companies';
import * as CompanyListParts from '@tools/company-list-parts';
import type { Subject } from '@tools/company-list-parts';
import * as JobCatalogParts from '@tools/job-catalog-parts';
import type { Candidate } from '@tools/job-catalog-parts';

/*
 * The parts of the refresh of the company list that read a company's own
 * site, with no network: the job boards a page links to, which of them to
 * trust, and the careers pages a home page links to. `company-site.ts`
 * fetches the pages.
 */

/** A link to a job board that a page holds, of a provider the studio reads or of another. */
export type FoundBoard =
  | { readonly kind: 'board'; readonly candidate: Candidate }
  | { readonly kind: 'other-ats'; readonly provider: OtherAts; readonly url: string };

/**
 * The patterns of the other providers' board links. Each takes a URL whose
 * host is the provider's, and gives the board's address: its host, and the
 * first part of its path when the board is named there.
 */
const otherAtsPatterns: ReadonlyArray<{
  readonly provider: OtherAts;
  readonly pattern: RegExp;
}> = [
  {
    provider: 'workday',
    pattern:
      /^https:\/\/([a-z0-9-]+\.wd\d+\.myworkdayjobs\.com)(\/(?:[a-z]{2}-[a-z]{2}\/)?[^/?#]+)?/iu,
  },
  {
    provider: 'workday',
    pattern: /^https:\/\/([a-z0-9-]+\.myworkdayjobs\.com)(\/(?:[a-z]{2}-[a-z]{2}\/)?[^/?#]+)?/iu,
  },
  {
    provider: 'smartrecruiters',
    pattern: /^https:\/\/((?:jobs|careers)\.smartrecruiters\.com)(\/[^/?#]+)/iu,
  },
  { provider: 'workable', pattern: /^https:\/\/(apply\.workable\.com)(\/[^/?#]+)/iu },
  {
    provider: 'rippling',
    pattern: /^https:\/\/(ats\.rippling\.com)(?:\/[a-z]{2}-[a-z]{2}(?=\/))?(\/[^/?#]+)/iu,
  },
  {
    provider: 'bamboohr',
    pattern: /^https:\/\/((?!www\.)[a-z0-9-]+\.bamboohr\.com)(\/(?:careers|jobs))/iu,
  },
  {
    provider: 'recruitee',
    pattern: /^https:\/\/((?!www\.|app\.|api\.)[a-z0-9-]+\.recruitee\.com)()/iu,
  },
  {
    provider: 'teamtailor',
    pattern: /^https:\/\/((?!www\.|app\.|api\.|scripts\.|assets\.)[a-z0-9-]+\.teamtailor\.com)()/iu,
  },
  { provider: 'icims', pattern: /^https:\/\/((?!www\.)[a-z0-9-]+\.icims\.com)()/iu },
  { provider: 'lever-eu', pattern: /^https:\/\/(jobs\.eu\.lever\.co)(\/[^/?#]+)/iu },
];

/** Paths of the other providers that name no board. */
const notOtherBoards = new Set(['/api', '/static', '/assets', '/embed', '/js', '/css', '/wday']);

/** The board that one URL names, or undefined. */
export function foundBoardOf(url: string): FoundBoard | undefined {
  const candidate = JobCatalogParts.candidateOf(url);
  if (candidate) {
    return { kind: 'board', candidate };
  }
  for (const { provider, pattern } of otherAtsPatterns) {
    const match = pattern.exec(url);
    const path = match?.[2] ?? '';
    if (match && !notOtherBoards.has(path.toLowerCase())) {
      return {
        kind: 'other-ats',
        provider,
        url: `https://${(match[1] ?? '').toLowerCase()}${path}`,
      };
    }
  }
  return undefined;
}

/** The URLs that a page holds, in its attributes, its scripts and its JSON, with escaped slashes undone. */
function urlsOf(html: string, base: string): string[] {
  const text = html
    .replaceAll(String.raw`\/`, '/')
    .replaceAll(String.raw`\u002F`, '/')
    .replaceAll('&amp;', '&');
  const found = new Set<string>();
  for (const match of text.matchAll(/https?:\/\/[^\s"'<>\\`)]+/giu)) {
    found.add(match[0]);
  }
  for (const match of text.matchAll(/\b(?:href|src)\s*=\s*["']([^"']+)["']/giu)) {
    try {
      found.add(new URL(match[1] ?? '', base).href);
    } catch {
      // A link that is not a URL names no page.
    }
  }
  return [...found];
}

/** The boards that a page links to, each once, readable boards first, in order of how often the page names them. */
export function boardsOnPage(html: string, base: string): FoundBoard[] {
  const counts = new Map<string, { board: FoundBoard; count: number }>();
  for (const url of urlsOf(html, base)) {
    const board = foundBoardOf(url);
    if (!board) {
      continue;
    }
    const key =
      board.kind === 'board'
        ? JobCatalogParts.candidateKey(board.candidate)
        : board.url.toLowerCase();
    const known = counts.get(key);
    counts.set(key, { board, count: (known?.count ?? 0) + 1 });
  }
  return [...counts.values()]
    .toSorted((a, b) => {
      const kind = Number(a.board.kind !== 'board') - Number(b.board.kind !== 'board');
      return kind === 0 ? b.count - a.count : kind;
    })
    .map((item) => item.board);
}

/**
 * What a company's own site says about its boards. A site may link to
 * other companies' boards, as the home page of a job board vendor or an
 * investor does. So a readable board is trusted when it holds the company's
 * name or is the only one the site links to; any other must confirm. A
 * board of another provider is kept when it holds the name or is the only
 * one.
 */
export function siteBoardsOf(
  subject: Subject,
  boards: ReadonlyArray<FoundBoard>,
): {
  readonly readable: ReadonlyArray<{ readonly candidate: Candidate; readonly trusted: boolean }>;
  readonly otherAts?: { readonly provider: OtherAts; readonly url: string };
} {
  const readable = boards.flatMap((board) => (board.kind === 'board' ? [board.candidate] : []));
  const others = boards.flatMap((board) =>
    board.kind === 'other-ats' ? [{ provider: board.provider, url: board.url }] : [],
  );
  const otherAts =
    others.find((board) => CompanyListParts.relates(subject, board.url)) ??
    (others.length === 1 ? others[0] : undefined);
  return {
    readable: readable
      .map((candidate) => ({
        candidate,
        trusted: readable.length === 1 || CompanyListParts.relates(subject, candidate.name),
      }))
      .toSorted((a, b) => Number(b.trusted) - Number(a.trusted)),
    ...(otherAts ? { otherAts } : {}),
  };
}

/** Words of a link's path or text that mark a careers page. */
const careersWord =
  /\b(?:careers?|jobs|join(?:-|\s)?us|work(?:-|\s)with(?:-|\s)us|open(?:-|\s)roles|hiring)\b/iu;

/** A whole path segment that names a careers page, not a word inside a longer slug such as a news story's. */
const careersSegment =
  /^(?:careers?|jobs|join(?:-?us)?|work-with-us|open-(?:roles|positions)|hiring)$/u;

/**
 * How surely a link on the company's own hosts leads to its careers page:
 * 4 for `/careers` or `/jobs`, 3 for a `careers.` or `jobs.` host, 2 for a
 * careers segment deeper in the path, 1 for a short link text that says so,
 * 0 for none.
 */
function careersScoreOf(url: URL, host: string, domain: string, text: string): number {
  const path = url.pathname.toLowerCase();
  const sub = host.split('.')[0] ?? '';
  if (/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?(?:careers?|jobs)\/?$/u.test(path)) {
    return 4;
  }
  if (/^(?:careers?|jobs)$/u.test(sub) && host !== domain) {
    return 3;
  }
  if (path.split('/').some((segment) => careersSegment.test(segment))) {
    return 2;
  }
  return careersWord.test(text) && text.length <= 40 && path.split('/').length <= 4 ? 1 : 0;
}

/**
 * The careers pages that a home page links to, best first: a link on the
 * company's own domain, or a subdomain of it, whose path or text says
 * careers or jobs. A `careers.` or `jobs.` host whose label is one of
 * `names` is the company's too, such as `careers.google.com` for Google on
 * `about.google`.
 */
export function careersLinksOf(
  html: string,
  base: string,
  domain: string,
  names: ReadonlySet<string> = new Set(),
): string[] {
  const scored = new Map<string, number>();
  for (const match of html.matchAll(
    /<a\b[^>]*\bhref\s*=\s*["']([^"'#]+)[^"']*["'][^>]*>(.*?)<\/a>/gisu,
  )) {
    let url: URL;
    try {
      url = new URL(match[1] ?? '', base);
    } catch {
      continue;
    }
    const host = url.hostname.toLowerCase().replace(/^www\./u, '');
    const own =
      host === domain ||
      host.endsWith(`.${domain}`) ||
      (/^(?:careers?|jobs)\./u.test(host) && names.has(CompanyListParts.domainLabelOf(host)));
    if (!/^https?:$/u.test(url.protocol) || !own) {
      continue;
    }
    const score = careersScoreOf(url, host, domain, CompanyListParts.textOf(match[2] ?? ''));
    if (score > 0) {
      const href = `${url.origin}${url.pathname}`;
      scored.set(href, Math.max(score, scored.get(href) ?? 0));
    }
  }
  return [...scored.entries()].toSorted((a, b) => b[1] - a[1]).map(([href]) => href);
}

/** A page of a company's own site: where it ended after redirects, and its HTML. */
export type Page = { readonly url: string; readonly html: string };

/** Whether a page reads as a careers page, not a home page that answers every path. */
export function looksLikeCareers(page: Page): boolean {
  if (foundBoardOf(page.url)) {
    return true;
  }
  const { hostname, pathname: path } = new URL(page.url);
  // The home of a careers host, such as jobs.netflix.com, is its careers page.
  if (/^(?:careers?|jobs)\./u.test(hostname)) {
    return true;
  }
  const title = CompanyListParts.textOf(/<title[^>]*>(.*?)<\/title>/isu.exec(page.html)?.[1] ?? '');
  return (
    path !== '/' && /careers?|jobs|join|hiring|open roles|positions/iu.test(`${title} ${path}`)
  );
}
