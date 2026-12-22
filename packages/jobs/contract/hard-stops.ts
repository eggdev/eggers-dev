import * as Applications from '@repo/jobs/contract/applications';
import * as Fields from '@repo/sync/contract/fields';

/**
 * The hard stops: what the owner states once, and what rules a job out
 * before any model reads it. Applicant tracking systems screen the same way:
 * knockouts are fixed rules on location, work authorization, sponsorship and
 * salary, checked once (ats-systems: `greenhouse/application-rules-overview`,
 * `workday/add-eligibility-questions-to-job-applications`). `contract/jobs.ts`
 * adds these fields to the preferences record and to its command.
 */

/** The currencies of the pay floor. A posting in another currency is never a stop. */
export const payCurrencies = [
  'USD',
  'EUR',
  'GBP',
  'CAD',
  'AUD',
  'NZD',
  'CHF',
  'SEK',
  'NOK',
  'DKK',
  'PLN',
  'INR',
  'SGD',
  'JPY',
] as const;
export type PayCurrency = (typeof payCurrencies)[number];

/** The longest value of each hard stop. */
export const hardStopLimits = {
  country: 60,
  countries: 20,
  /** The highest yearly pay floor, in whole units of its currency. */
  payFloor: 10_000_000,
} as const;

/**
 * The fields of the hard stops. `authorizedIn` names the countries where the
 * owner may work, `needsSponsorship` says the owner needs a visa sponsor,
 * `payFloor` is the lowest yearly pay in `payCurrency` (0 is none), and
 * `workplaces` the kinds of workplace the owner takes (empty takes each). The
 * places come from the preferences' `places`. They came after the first
 * release, so a client reads a missing one as not set.
 */
export const hardStopFields = {
  authorizedIn: Fields.optional(Fields.list(Fields.text({ max: hardStopLimits.country }))),
  needsSponsorship: 'boolean?',
  payFloor: 'integer?',
  payCurrency: Fields.optional(Fields.oneOf(...payCurrencies)),
  workplaces: Fields.optional(Fields.list(Fields.oneOf(...Applications.workplaces))),
} as const;

/** The kinds of a hard stop that a job fails. */
export const stopKinds = ['workplace', 'place', 'authorization', 'sponsorship', 'pay'] as const;
export type StopKind = (typeof stopKinds)[number];

/** One hard stop that a job fails, with its reason in plain words. */
export type FitStop = { readonly kind: StopKind; readonly text: string };
