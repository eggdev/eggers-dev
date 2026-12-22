import * as Applications from '@repo/jobs/contract/applications';
import * as ApplyGuide from '@repo/jobs/contract/apply-guide';
import type { ApplyArtifact, ApplyChannel } from '@repo/jobs/contract/apply-guide';
import * as Boards from '@repo/jobs/contract/boards';
import * as Companies from '@repo/jobs/contract/companies';
import type { Company } from '@repo/jobs/contract/companies';
import companiesText from '@repo/jobs/contract/companies.txt';
import * as CompanyRules from '@repo/jobs/contract/company-rules';
import * as HtmlScan from '@repo/jobs/contract/html-scan';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import * as HtmlText from '@repo/jobs/service/html-text';
import { Context, Effect, Layer } from 'effect';
import type { Duration } from 'effect';

/**
 * Fetches and parses a company's own careers page into structured, safe
 * application instructions. Uses deterministic HTML/regex scanning only — never
 * hands raw third-party HTML to an LLM — and strips snippets that trip
 * prompt-injection checks.
 */

const droppedElements = new Set([
  'script',
  'style',
  'noscript',
  'template',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'head',
  'title',
]);

export type ExtractedCareersGuide = {
  readonly channel: ApplyChannel;
  readonly email: string;
  readonly subjectHint: string;
  readonly externalUrl: string;
  readonly artifacts: ReadonlyArray<ApplyArtifact>;
  readonly snippet: string;
  readonly overridesAts: boolean;
};

function hrefOf(attrs: string): string {
  const match = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/iu.exec(attrs);
  const raw = match?.[1] ?? match?.[2] ?? match?.[3] ?? '';
  return raw ? HtmlText.decodeEntities(raw).trim() : '';
}

function subjectParam(rawQuery: string): string {
  const match = /(?:^|&)subject=([^&]+)/iu.exec(rawQuery);
  if (!match?.[1]) {
    return '';
  }
  try {
    return decodeURIComponent(match[1].replaceAll('+', ' '))
      .trim()
      .slice(0, ApplyGuide.applyGuideLimits.subjectHint);
  } catch {
    return '';
  }
}

function recordMailto(
  href: string,
  mailtoCounts: Map<string, number>,
  subjectsByEmail: Map<string, Set<string>>,
) {
  const [addrRaw = '', query = ''] = href.slice('mailto:'.length).split('?');
  const addr = addrRaw.trim().toLowerCase();
  if (Applications.emailProblem(addr) !== undefined) {
    return;
  }
  mailtoCounts.set(addr, (mailtoCounts.get(addr) ?? 0) + 1);
  const subject = subjectParam(query);
  if (subject) {
    const set = subjectsByEmail.get(addr) ?? new Set<string>();
    set.add(subject);
    subjectsByEmail.set(addr, set);
  }
}

function scanAnchorLinks(html: string) {
  const mailtoCounts = new Map<string, number>();
  const subjectsByEmail = new Map<string, Set<string>>();
  let externalUrl = '';
  const cleaned = HtmlScan.stripDroppedElements(html, droppedElements);
  for (const tag of HtmlScan.scanHtmlTags(cleaned)) {
    if (tag.closing || tag.name !== 'a') {
      continue;
    }
    const href = hrefOf(tag.attrs);
    if (!href) {
      continue;
    }
    if (/^mailto:/iu.test(href)) {
      recordMailto(href, mailtoCounts, subjectsByEmail);
    } else if (!externalUrl && ApplyGuide.isExternalApplyFormUrl(href)) {
      externalUrl = href;
    }
  }
  const topMailto = [...mailtoCounts.entries()].toSorted(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  )[0];
  const email = topMailto?.[0] ?? '';
  const subjects = email ? (subjectsByEmail.get(email) ?? new Set<string>()) : new Set<string>();
  const subjectHint = subjects.size > 1 ? 'Exact role title in subject' : ([...subjects][0] ?? '');
  return { email, subjectHint, externalUrl, mailtoCount: topMailto?.[1] ?? 0 };
}

function channelOf(email: string, externalUrl: string): ApplyChannel {
  if (email) {
    return 'email';
  }
  return externalUrl ? 'form' : 'ats';
}

/**
 * Extracts a safe, structured apply guide from a company's careers-page HTML.
 * Any `snippet` that triggers prompt-injection checks is cleared while
 * structured fields remain intact.
 */
export function extractApplyGuideFromHtml(html: string, sourceUrl: string): ExtractedCareersGuide {
  const anchors = scanAnchorLinks(html);
  const visibleText = HtmlText.textOf(html, 40_000);
  const fromText = ApplyGuide.extractApplyGuideFromText(visibleText, sourceUrl, 'careers-page');
  const email = anchors.email || fromText.email;
  const externalUrl = anchors.externalUrl || fromText.externalUrl;
  const channel = channelOf(email, externalUrl);
  const rawSnippet = fromText.snippet;
  const safeSnippet =
    rawSnippet && PromptGuard.scanListingForInjections({ posting: rawSnippet }).allAlerts.length > 0
      ? ''
      : ApplyGuide.clipGuideText(rawSnippet, ApplyGuide.applyGuideLimits.snippet);
  const artifacts = [
    ...new Set([
      ...fromText.artifacts,
      ...ApplyGuide.extractArtifacts(anchors.subjectHint),
      ...(anchors.mailtoCount > 1 && anchors.subjectHint ? (['subject-line'] as const) : []),
    ]),
  ];
  return {
    channel,
    email,
    subjectHint: anchors.subjectHint || fromText.subjectHint,
    externalUrl,
    artifacts,
    snippet: safeSnippet,
    overridesAts: channel !== 'ats',
  };
}

/** Public HTTPS check that blocks localhost, IP literals, and non-HTTP schemes to prevent SSRF. */
export function isPublicCareersUrl(url: string): boolean {
  if (!Boards.isWebAddress(url) || url.length > ApplyGuide.applyGuideLimits.url) {
    return false;
  }
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') {
    return false;
  }
  const host = parsed.hostname.toLowerCase();
  return !(
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.includes(':') ||
    /^\d+\.\d+\.\d+\.\d+$/u.test(host)
  );
}

const bundledCompanies = Companies.companiesOf(companiesText);

/**
 * Resolves the company's own site careers URL from the checked-in `companies.txt`
 * directory, matching by ATS board key first and then normalized company name.
 */
export function careersUrlOfCompany(
  companyName: string,
  jobOrBoardUrl = '',
  companies: ReadonlyArray<Company> = bundledCompanies,
): string {
  const board = jobOrBoardUrl ? Boards.boardOf(jobOrBoardUrl) : undefined;
  if (board) {
    const byBoard = companies.find(
      (entry) =>
        entry.status === 'board' &&
        entry.provider === board.provider &&
        entry.board.toLowerCase() === board.name.toLowerCase(),
    );
    if (byBoard?.careers && isPublicCareersUrl(byBoard.careers)) {
      return byBoard.careers;
    }
  }
  const key = CompanyRules.companyKeyOf(companyName);
  if (!key) {
    return '';
  }
  const byName = companies.find((entry) => CompanyRules.companyKeyOf(entry.name) === key);
  return byName?.careers && isPublicCareersUrl(byName.careers) ? byName.careers : '';
}

export type CareersPageFetchError = {
  readonly problem: string;
};

/** Effect service for fetching a company's own careers page HTML (faked in tests). */
export class CareersPages extends Context.Service<
  CareersPages,
  {
    readonly readHtml: (url: string) => Effect.Effect<string, CareersPageFetchError>;
  }
>()('jobs/CareersPages') {}

const maxHtmlBytes = 1_000_000;
const maxRedirects = 2;
const fetchTimeout: Duration.Input = '8 seconds';
const userAgent = 'job-board-reader/1.0';

function fetchOnce(targetUrl: string) {
  return Effect.tryPromise({
    try: (signal) =>
      fetch(targetUrl, {
        signal,
        redirect: 'manual',
        headers: {
          accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
          'user-agent': userAgent,
        },
      }),
    catch: () => ({ problem: 'Could not reach the careers page.' }),
  });
}

function fetchCareersHtml(initialUrl: string): Effect.Effect<string, CareersPageFetchError> {
  return Effect.gen(function* () {
    let url = initialUrl;
    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      if (!isPublicCareersUrl(url)) {
        return yield* Effect.fail({ problem: 'Careers URL must be a public https address.' });
      }
      const response = yield* fetchOnce(url);
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location') ?? '';
        if (!location || hop === maxRedirects) {
          return yield* Effect.fail({ problem: 'Careers page redirected too many times.' });
        }
        try {
          url = new URL(location, url).toString();
        } catch {
          return yield* Effect.fail({ problem: 'Careers page sent an invalid redirect.' });
        }
        continue;
      }
      if (!response.ok) {
        return yield* Effect.fail({
          problem: `Careers page answered ${String(response.status)}.`,
        });
      }
      const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
      if (contentType && !contentType.includes('html') && !contentType.includes('text/plain')) {
        return yield* Effect.fail({ problem: 'Careers page did not return HTML.' });
      }
      const length = Number(response.headers.get('content-length') ?? '0');
      if (length > maxHtmlBytes) {
        return yield* Effect.fail({ problem: 'Careers page was too large to scan.' });
      }
      const body = yield* Effect.tryPromise({
        try: () => response.text(),
        catch: () => ({ problem: 'Careers page response broke off.' }),
      });
      return body.length > maxHtmlBytes ? body.slice(0, maxHtmlBytes) : body;
    }
    return yield* Effect.fail({ problem: 'Careers page redirected too many times.' });
  }).pipe(
    Effect.timeoutOrElse({
      duration: fetchTimeout,
      orElse: () => Effect.fail({ problem: 'Careers page did not answer in time.' }),
    }),
  );
}

export const CareersPagesLive = Layer.succeed(CareersPages)({
  readHtml: fetchCareersHtml,
});
