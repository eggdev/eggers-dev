import { domainOf, normal, textOf } from '@tools/company-list-parts';
import type { Subject } from '@tools/company-list-parts';
import { boardsOnPage, careersLinksOf, foundBoardOf } from '@tools/company-site-parts';
import type { FoundBoard } from '@tools/company-site-parts';
import { candidateKey } from '@tools/job-catalog-parts';

/*
 * Reads a company's own site for the company list: its home page, and the
 * careers pages it links to, for its careers page and the job boards it
 * links to. `company-list.ts` runs it. Each company is another host, so
 * the pages of one company are read one at a time.
 */

/** The User-Agent of every request of the refresh: generic, with no personal details. */
export const userAgent = 'Mozilla/5.0 (compatible; company-list/1.0)';

/** A page of a company's own site: where it ended after redirects, and its HTML. */
type Page = { readonly url: string; readonly html: string };

/** One page of a company's own site, following redirects, or undefined when it does not answer. */
async function ownPage(url: string): Promise<Page | undefined> {
  try {
    const response = await fetch(url, {
      headers: { 'user-agent': userAgent, accept: 'text/html,application/xhtml+xml' },
      signal: AbortSignal.timeout(12_000),
    });
    if (!response.ok) {
      return undefined;
    }
    const type = response.headers.get('content-type') ?? '';
    if (type !== '' && !type.includes('html')) {
      return { url: response.url, html: '' };
    }
    const html = await response.text();
    return { url: response.url, html: html.slice(0, 5_000_000) };
  } catch {
    return undefined;
  }
}

/** Whether a page reads as a careers page, not a home page that answers every path. */
function looksLikeCareers(page: Page): boolean {
  if (foundBoardOf(page.url)) {
    return true;
  }
  const path = new URL(page.url).pathname;
  const title = textOf(/<title[^>]*>(.*?)<\/title>/isu.exec(page.html)?.[1] ?? '');
  return (
    path !== '/' && /careers?|jobs|join|hiring|open roles|positions/iu.test(`${title} ${path}`)
  );
}

/** What a company's own site says: its careers page, and the boards its pages link to. */
export async function siteOf(
  subject: Subject,
): Promise<{ careers: string; boards: Array<FoundBoard> }> {
  const { domain } = subject;
  const boards: Array<FoundBoard> = [];
  if (domain === '') {
    return { careers: '', boards };
  }
  const home = (await ownPage(`https://${domain}/`)) ?? (await ownPage(`http://${domain}/`));
  if (!home) {
    return { careers: '', boards };
  }
  const homeDomain = domainOf(home.url);
  const fromUrl = (url: string) => {
    const board = foundBoardOf(url);
    if (board) {
      boards.push(board);
    }
  };
  fromUrl(home.url);
  boards.push(...boardsOnPage(home.html, home.url));
  const names = new Set([normal(subject.name), normal(subject.slug)]);
  const links = new Set([
    ...careersLinksOf(home.html, home.url, homeDomain, names),
    ...(homeDomain === domain ? [] : careersLinksOf(home.html, home.url, domain, names)),
  ]);
  const toVisit = [...links].slice(0, 2);
  if (toVisit.length === 0) {
    toVisit.push(new URL('/careers', home.url).href, new URL('/jobs', home.url).href);
  }
  const visited = new Set<string>([home.url]);
  let careers = '';
  for (let index = 0; index < toVisit.length && visited.size <= 4; index += 1) {
    const url = toVisit[index] ?? '';
    if (visited.has(url)) {
      continue;
    }
    visited.add(url);
    const page = await ownPage(url);
    if (!page || (visited.has(page.url) && page.url !== url) || !looksLikeCareers(page)) {
      continue;
    }
    visited.add(page.url);
    if (careers === '') {
      careers = page.url;
    }
    fromUrl(page.url);
    const found = boardsOnPage(page.html, page.url);
    boards.push(...found);
    // A careers page that names no board may lead to its open roles on another page.
    if (found.length === 0 && toVisit.length < 4) {
      const deeper = careersLinksOf(page.html, page.url, domainOf(page.url)).find(
        (link) => !visited.has(link) && link !== url,
      );
      if (deeper) {
        toVisit.push(deeper);
      }
    }
  }
  const seen = new Set<string>();
  const unique = boards.filter((board) => {
    const key = board.kind === 'board' ? candidateKey(board.candidate) : board.url.toLowerCase();
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
  // A board the studio reads comes first.
  return {
    careers,
    boards: unique.toSorted((a, b) => Number(a.kind !== 'board') - Number(b.kind !== 'board')),
  };
}
