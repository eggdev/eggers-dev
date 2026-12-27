import type { Role } from '@repo/bank/contract/bank';
import * as Limits from '@repo/bank/contract/limits';

/**
 * The checks of the bank. They are plain functions, so the studio checks a
 * value before it runs a command, and the server runs the same check before
 * it writes. An empty month is always valid: it is not set yet.
 */

/** The first and the last year that a role can start or end in. */
export const yearRange = { first: 1950, last: 2100 } as const;

const monthShape = /^(\d{4})-(0[1-9]|1[0-2])$/u;

/** A month as the bank stores it: `YYYY-MM`. */
export function monthOf(year: number, monthNumber: number): string {
  return `${String(year).padStart(4, '0')}-${String(monthNumber).padStart(2, '0')}`;
}

/** The year and the month of a stored month, or undefined when it is empty or not a month. */
export function partsOf(value: string): { year: number; month: number } | undefined {
  const match = monthShape.exec(value);
  if (!match) {
    return undefined;
  }
  return { year: Number(match[1]), month: Number(match[2]) };
}

/** Why a stored month is not one, as a sentence, or undefined. */
export function monthProblem(value: string): string | undefined {
  if (value === '') {
    return undefined;
  }
  const parts = partsOf(value);
  if (!parts) {
    return 'Choose a month and a year.';
  }
  if (parts.year < yearRange.first || parts.year > yearRange.last) {
    return `Choose a year from ${yearRange.first} to ${yearRange.last}.`;
  }
  return undefined;
}

/** The dates of a role that a check reads. */
type Dates = Pick<Role, 'start' | 'end'>;

/**
 * Why the dates of a role cannot be saved, as one sentence, or undefined.
 * An end before the start is the one rule between them.
 */
export function datesProblem(dates: Dates): string | undefined {
  const problem = monthProblem(dates.start) ?? monthProblem(dates.end);
  if (problem) {
    return problem;
  }
  if (dates.start !== '' && dates.end !== '' && dates.end < dates.start) {
    return 'The end comes before the start. Choose an end on or after the start.';
  }
  return undefined;
}

const monthNames = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/** The name of each month, January first, for a choice of month. */
export const monthLabels: ReadonlyArray<string> = monthNames;

/** A stored month in words, such as "March 2024", or '' when it is empty or not a month. */
export function monthLabel(value: string): string {
  const parts = partsOf(value);
  return parts ? `${monthNames[parts.month - 1]} ${parts.year}` : '';
}

/**
 * The dates of a role in words, such as "March 2021 to now". With no
 * start, it is ''.
 */
export function datesLabel(dates: Dates): string {
  const start = monthLabel(dates.start);
  if (!start) {
    return '';
  }
  return `${start} to ${dates.end ? monthLabel(dates.end) : 'now'}`;
}

/** The longest host name that DNS allows. */
const longestHost = 253;

const hostLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u;
const topLabel = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/u;

/**
 * The scheme, the host and whatever follows it, of a bare domain or a whole
 * link. The host part holds no `/`, `?`, `#` or space; it may still hold a
 * user or a port, which `websiteOf` refuses.
 */
const linkShape = /^(?:([a-z][a-z0-9+.-]*):\/\/)?([^/?#\s]+)(?:[/?#]\S*)?$/iu;

/**
 * The website of an employer as the bank stores it: the `https://` origin of
 * a bare domain or a whole link, with the host in lower case and no path,
 * query or fragment. `nba.com/teams?x=1` gives `https://nba.com`. An empty
 * text gives '', which clears the website. Anything that is not a web host,
 * such as a mail address, a bare word or an IP address, gives undefined.
 */
export function websiteOf(text: string): string | undefined {
  const trimmed = text.trim();
  if (trimmed === '') {
    return '';
  }
  const match = linkShape.exec(trimmed);
  const scheme = match?.[1]?.toLowerCase();
  if (!match || (scheme !== undefined && scheme !== 'https' && scheme !== 'http')) {
    return undefined;
  }
  const host = (match[2] ?? '').toLowerCase().replace(/\.$/u, '');
  const labels = host.split('.');
  const top = labels.at(-1) ?? '';
  if (
    host.length > longestHost ||
    labels.length < 2 ||
    !labels.every((label) => hostLabel.test(label)) ||
    !topLabel.test(top)
  ) {
    return undefined;
  }
  return `https://${host}`;
}

/** The sentence of a website that `websiteOf` refuses. */
export const notAWebsite = "This is not a website. Write the employer's site, such as nba.com.";

/** Why a text cannot be saved as the employer's website, as a sentence, or undefined. */
export function websiteProblem(text: string): string | undefined {
  return websiteOf(text) === undefined ? notAWebsite : undefined;
}

/**
 * The host of a stored website without `https://` or a leading `www.`, such
 * as `nba.com`, to label a link to it. An empty website gives ''.
 */
export function websiteLabel(website: string): string {
  return website.replace(/^https?:\/\//u, '').replace(/^www\./u, '');
}

/** Why a stored year is not one, as a sentence, or undefined. An empty year is not set yet. */
export function yearProblem(value: string): string | undefined {
  if (value === '') {
    return undefined;
  }
  if (!/^\d{4}$/u.test(value)) {
    return 'Type the year with four digits, such as 2021.';
  }
  const number = Number(value);
  return number < yearRange.first || number > yearRange.last
    ? `Type a year from ${yearRange.first} to ${yearRange.last}.`
    : undefined;
}

/**
 * A link as the bank stores it, such as the page that proves a
 * certification: a whole `https://` or `http://` link, with `https://` put
 * before a bare one, such as `credly.com/badges/1`. An empty text gives '',
 * which clears it. Text whose host is not a web host gives undefined.
 */
export function linkOf(text: string): string | undefined {
  const trimmed = text.trim();
  if (trimmed === '') {
    return '';
  }
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//iu.exec(trimmed)?.[1]?.toLowerCase();
  const whole = scheme === undefined ? `https://${trimmed}` : trimmed;
  if (/\s/u.test(whole) || websiteOf(whole) === undefined) {
    return undefined;
  }
  try {
    return new URL(whole).href;
  } catch {
    return undefined;
  }
}

/** The sentence of a link that `linkOf` refuses. */
export const notALink = 'This is not a web address. Paste the link, such as credly.com/badges/…';

/** Why a whole link exceeds the bank's stored length limit. */
export function linkLengthProblem(link: string): string | undefined {
  const limit = Limits.bankLimits.website;
  return link.length > limit ? `Use a web address of at most ${limit} characters.` : undefined;
}

/** Why a text cannot be saved as a link, as a sentence, or undefined. */
export function linkProblem(text: string): string | undefined {
  const link = linkOf(text);
  return link === undefined ? notALink : linkLengthProblem(link);
}

/** The sentence of a side project's link that `linkOf` refuses. */
export const notASideLink =
  "This is not a web address. Paste the side project's link, such as apps.apple.com/us/app/…";

/**
 * The website of a role as the bank stores it. A job keeps the employer's
 * origin (`websiteOf`). A side project keeps its whole public link
 * (`linkOf`), such as the page of an app in a store, since its origin alone
 * names the store and not the project.
 */
export function roleWebsiteOf(text: string, kind: 'job' | 'side'): string | undefined {
  if (kind === 'job') {
    return websiteOf(text);
  }
  // A bare site keeps no lone "/" after its host, as a job's origin keeps none.
  return linkOf(text)?.replace(/^(https?:\/\/[^/?#]+)\/$/u, '$1');
}

/** The sentence of a website that a role of this kind cannot store. */
export const notAWebsiteFor = (kind: 'job' | 'side') =>
  kind === 'side' ? notASideLink : notAWebsite;

/**
 * Why a text cannot be saved as the website of a role of this kind, as a
 * sentence, or undefined. A link is measured as it is stored, so a bare
 * address that fits the limit but not with `https://` before it is refused
 * here, before the record would refuse it on the server.
 */
export function roleWebsiteProblem(text: string, kind: 'job' | 'side'): string | undefined {
  const website = roleWebsiteOf(text, kind);
  if (website === undefined) {
    return notAWebsiteFor(kind);
  }
  return website.length > Limits.bankLimits.website
    ? `The website has ${website.length} characters with https:// before it. It takes at most ${Limits.bankLimits.website}.`
    : undefined;
}
