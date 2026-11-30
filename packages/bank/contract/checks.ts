import type { Role } from '@repo/bank/contract/bank';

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
