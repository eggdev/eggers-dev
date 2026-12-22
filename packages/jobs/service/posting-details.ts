import * as Applications from '@repo/jobs/contract/applications';
import type { Workplace } from '@repo/jobs/contract/applications';
import * as HtmlText from '@repo/jobs/service/html-text';

/*
 * The details of a posting beside its text, as each board writes them: the
 * time it went up, the workplace, the kind of employment and the pay.
 * `postings.ts` reads each board with them.
 */

const line = (text: string, max: number) => HtmlText.plainText(text, max).replaceAll('\n', ' ');

/** A time a board gives, as an ISO time, or '' when it gives none or one that is not a time. */
export function timeOf(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') {
    return '';
  }
  const date = new Date(value);
  const millis = date.getTime();
  // A time before 2000 is a board's placeholder, not the day of a posting.
  return Number.isNaN(millis) || millis < Date.UTC(2000, 0, 1) ? '' : date.toISOString();
}

const amount = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

/** A range of pay in words, such as "120,000–150,000 USD a year", or '' with no amount. */
export function payOf(
  min: number | null | undefined,
  max: number | null | undefined,
  currency: string | null | undefined,
  per = '',
): string {
  const amounts = [min, max].filter(
    (value): value is number => typeof value === 'number' && value > 0,
  );
  if (amounts.length === 0) {
    return '';
  }
  const range = [...new Set(amounts)].map((value) => amount.format(value)).join('–');
  return line(
    [range, currency ?? '', per].filter(Boolean).join(' '),
    Applications.applicationLimits.pay,
  );
}

/** Lever's pay intervals, in words. */
export const leverIntervals: globalThis.Record<string, string> = {
  'per-year-salary': 'a year',
  'per-month-salary': 'a month',
  'per-week-salary': 'a week',
  'per-day-wage': 'a day',
  'per-hour-wage': 'an hour',
};

/** The workplace of each value of Lever's and Ashby's `workplaceType`. */
export const leverWorkplaces: globalThis.Record<string, Workplace> = {
  remote: 'Remote',
  hybrid: 'Hybrid',
  'on-site': 'On-site',
};
export const ashbyWorkplaces: globalThis.Record<string, Workplace> = {
  Remote: 'Remote',
  Hybrid: 'Hybrid',
  OnSite: 'On-site',
};

/** Ashby's kinds of employment, in words. */
export const ashbyEmployment: globalThis.Record<string, string> = {
  FullTime: 'Full-time',
  PartTime: 'Part-time',
  Intern: 'Internship',
  Contract: 'Contract',
  Temporary: 'Temporary',
};

/** The workplace that a place names, for a board that has no field for it. */
export function workplaceOfPlace(place: string): Workplace | '' {
  if (/\bremote\b/iu.test(place)) {
    return 'Remote';
  }
  return /\bhybrid\b/iu.test(place) ? 'Hybrid' : '';
}
