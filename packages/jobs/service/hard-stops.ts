import type { Workplace } from '@repo/jobs/contract/applications';
import * as HardStops from '@repo/jobs/contract/hard-stops';
import type { FitStop, PayCurrency } from '@repo/jobs/contract/hard-stops';
import * as Places from '@repo/jobs/contract/places';
import type { PreferenceLists } from '@repo/jobs/contract/preferences';
import type { JobRow } from '@repo/jobs/repo/rows-jobs';
import * as Countries from '@repo/jobs/service/countries';

/**
 * The hard stops of a job: fixed rules, run before any model reads it, as an
 * applicant tracking system runs its knockout rules (ats-systems:
 * `greenhouse/application-rules-overview`, `ashby/auto-reject-applications`,
 * `workday/steps-automatically-advance-or-decline-candidates`). Each rule
 * reads the board's structured field first (`workplace`, `pay`), then the
 * posting's own words. A posting that is silent, or says something the rule
 * cannot read for sure, is never a stop. Each reason says what the posting
 * says and what the owner set, in plain words.
 */

/** What the rules read of a job. */
export type StopJob = Pick<JobRow, 'title' | 'place' | 'posting' | 'workplace' | 'pay'>;

/** The longest reason of a stop, as the fit line takes it. */
const longest = 300;

/** A sentence of a text cut to fit a reason, with its spaces collapsed. */
function quoteOf(text: string, index: number): string {
  const start = Math.max(
    0,
    ...['.', '!', '?', '\n'].map((mark) => text.lastIndexOf(mark, index) + 1),
  );
  const ends = ['.', '!', '?', '\n']
    .map((mark) => text.indexOf(mark, index))
    .filter((end) => end !== -1);
  const end = ends.length > 0 ? Math.min(...ends) + 1 : text.length;
  const sentence = text.slice(start, end).replaceAll(/\s+/gu, ' ').trim();
  return sentence.length > 180 ? `${sentence.slice(0, 177).trim()}…` : sentence;
}

const fitted = (text: string) => (text.length > longest ? `${text.slice(0, longest - 1)}…` : text);

/* ------------------------------------------------------------------ */
/* Workplace and place                                                 */
/* ------------------------------------------------------------------ */

const remoteWords = /\b(?:remote|work from home|wfh|fully distributed)\b/iu;
const hybridWords = /\bhybrid\b/iu;
const onSiteWords =
  /\b(?:on[- ]?site(?!\s+interview)|in[- ]office|in the office \d|office[- ]based|in[- ]person role|not (?:a )?remote|no remote|non[- ]remote)\b/iu;

/** The kind of workplace that a text names, when it names exactly one. */
function workplaceOfText(text: string): Workplace | '' {
  const hybrid = hybridWords.test(text);
  const onSite = onSiteWords.test(text);
  const remote =
    remoteWords.test(text) && !/\b(?:not (?:a )?remote|no remote|non[- ]remote)\b/iu.test(text);
  if (hybrid) {
    return 'Hybrid';
  }
  if (onSite && !remote) {
    return 'On-site';
  }
  return remote && !onSite ? 'Remote' : '';
}

/** The workplace of a job: the board's field, else its place, else its posting, when it says one. */
export function workplaceOfJob(job: StopJob): Workplace | '' {
  if (job.workplace === 'Remote' || job.workplace === 'Hybrid' || job.workplace === 'On-site') {
    return job.workplace;
  }
  return workplaceOfText(job.place) || workplaceOfText(job.posting);
}

const workplaceWords: globalThis.Record<Workplace, string> = {
  Remote: 'remote',
  Hybrid: 'hybrid',
  'On-site': 'on-site',
};

/** "remote and hybrid", from the workplaces the owner takes. */
function listWords(items: ReadonlyArray<string>): string {
  if (items.length <= 1) {
    return items.join('');
  }
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1) ?? ''}`;
}

/* ------------------------------------------------------------------ */
/* Authorization and sponsorship                                       */
/* ------------------------------------------------------------------ */

const authorizationPatterns = [
  /\b(?:authori[sz]ed|eligible|legally (?:able|permitted|entitled)|permitted|entitled|the (?:legal )?right)\s+to\s+(?:live and )?work\s+(?:full[- ]time\s+)?(?:in|within|for)\s+((?:the\s+)?[^.;\n]{2,60})/giu,
  /\b(?:work|employment)\s+(?:authori[sz]ation|permit|eligibility|rights?)\s+(?:in|for|within)\s+((?:the\s+)?[^.;\n]{2,60})/giu,
];

/**
 * The countries whose right to work a posting asks for, with the sentence
 * that asks. Only a country the rules know counts.
 */
function askedAuthorization(posting: string): { countries: ReadonlyArray<string>; quote: string } {
  for (const pattern of authorizationPatterns) {
    for (const match of posting.matchAll(pattern)) {
      const asked = Countries.countriesIn(match[1] ?? '');
      if (asked.length > 0) {
        return { countries: asked, quote: quoteOf(posting, match.index) };
      }
    }
  }
  return { countries: [], quote: '' };
}

const noSponsorshipPatterns = [
  /\b(?:unable|not able|cannot|can ?not|can't|will not|won't|do not|does not|don't|doesn't|are not able|is not able)\s+(?:to\s+)?(?:currently\s+)?(?:provide|offer|support|consider)?\s*(?:visa|immigration|employment|work)?\s*sponsor/iu,
  /\bno\s+(?:visa\s+|immigration\s+|employment\s+)?sponsorship\b/iu,
  /\b(?:visa\s+|immigration\s+)?sponsorship\s+(?:is\s+)?(?:not\s+(?:available|offered|provided|possible)|unavailable)\b/iu,
  /\bwithout\s+(?:the\s+need\s+for\s+)?(?:(?:current|now)\s+or\s+(?:in\s+the\s+)?future\s+)?(?:visa\s+|employer\s+|immigration\s+|company\s+)?sponsorship\b/iu,
  /\bnot\s+(?:be\s+)?eligible\s+for\s+(?:visa\s+|immigration\s+)?sponsorship\b/iu,
];

/** The sentence of a posting that says it does not sponsor a visa, or ''. */
function noSponsorshipQuote(posting: string): string {
  for (const pattern of noSponsorshipPatterns) {
    const match = pattern.exec(posting);
    if (match) {
      return quoteOf(posting, match.index);
    }
  }
  return '';
}

/* ------------------------------------------------------------------ */
/* Pay                                                                 */
/* ------------------------------------------------------------------ */

const symbols: ReadonlyArray<readonly [string, PayCurrency]> = [
  ['CA$', 'CAD'],
  ['C$', 'CAD'],
  ['AU$', 'AUD'],
  ['A$', 'AUD'],
  ['NZ$', 'NZD'],
  ['US$', 'USD'],
  ['$', 'USD'],
  ['€', 'EUR'],
  ['£', 'GBP'],
];

const symbolPattern = symbols.map(([symbol]) => Countries.escape(symbol)).join('|');
const codePattern = HardStops.payCurrencies.join('|');
const amountPattern = String.raw`\d{1,3}(?:[,.  ]\d{3})+|\d+(?:\.\d+)?\s?[kK]\b|\d{4,7}`;
const fieldAmountPattern = String.raw`\d{1,3}(?:[,.  ]\d{3})+|\d+(?:\.\d+)?\s?[kKmM]\b|\d{4,7}`;

/** A pay amount as a number: "120,000", "120k", "1.1M", "120.000" or "120000". */
function amountOf(text: string): number {
  const compact = text.replaceAll(/\s/gu, '');
  if (/[mM]$/u.test(compact)) {
    return Number(compact.slice(0, -1)) * 1_000_000;
  }
  if (/[kK]$/u.test(compact)) {
    return Number(compact.slice(0, -1)) * 1000;
  }
  return Number(compact.replaceAll(/[,. ]/gu, ''));
}

type Pay = { readonly top: number; readonly currency: PayCurrency; readonly yearly: boolean };

const yearlyWords =
  /^\s*(?:\/\s*(?:yr|year)|(?:a|per)\s+(?:year|annum)|annual(?:ly)?|yearly|p\.?a\.?)\b/iu;
const otherPeriods =
  /^\s*(?:\/\s*(?:hr|hour|h|mo|month|wk|week|day)|(?:an?|per)\s+(?:hour|month|week|day)|hourly|monthly|weekly|daily)\b/iu;
const notPay =
  /^\s*(?:[mMbB]\b|million|billion|in\s+(?:funding|revenue)|signing|sign-on|bonus|stipend|budget|allowance|equity|relocation)/iu;

/**
 * The pay of the board's field, such as "120,000–150,000 USD a year". A
 * field with no currency, or one that is not yearly, reads as none.
 */
function payOfField(pay: string): Pay | undefined {
  const currency = HardStops.payCurrencies.find((code) =>
    new RegExp(`\\b${code}\\b`, 'u').test(pay),
  );
  const amounts = [...pay.matchAll(new RegExp(fieldAmountPattern, 'gu'))].map((match) =>
    amountOf(match[0]),
  );
  if (!currency || amounts.length === 0) {
    return undefined;
  }
  const yearly = /\ba year\b/u.test(pay) || !/\ba (?:month|week|day)\b|\ban hour\b/u.test(pay);
  return { top: Math.max(...amounts), currency, yearly };
}

/**
 * The yearly pay that a posting's text states: a range with a currency, or
 * one amount with a currency and "a year". The highest top counts, so a
 * second, higher band of a posting is never cut. A bonus, a budget, funding
 * and an hourly rate are not pay.
 */
function payOfText(posting: string): Pay | undefined {
  const range = new RegExp(
    String.raw`(${symbolPattern})?\s?(${amountPattern})(?:\s*(?:-|–|—|to)\s*(?:${symbolPattern})?\s?(${amountPattern}))?\s?(${codePattern})?`,
    'gu',
  );
  let best: Pay | undefined;
  for (const match of posting.matchAll(range)) {
    const [whole, symbol, low = '', high, code] = match;
    const after = posting.slice(match.index + whole.length, match.index + whole.length + 30);
    const currency =
      HardStops.payCurrencies.find((known) => known === code) ??
      symbols.find(([mark]) => mark === symbol)?.[1];
    if (!currency || notPay.test(after) || otherPeriods.test(after)) {
      continue;
    }
    const amounts = [amountOf(low), ...(high ? [amountOf(high)] : [])];
    if (amounts.some((value) => value < 10_000 || value > 5_000_000)) {
      continue;
    }
    if (!high && !yearlyWords.test(after)) {
      continue;
    }
    const top = Math.max(...amounts);
    if (!best || top > best.top) {
      best = { top, currency, yearly: true };
    }
  }
  return best;
}

const money = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

/* ------------------------------------------------------------------ */
/* The stops                                                           */
/* ------------------------------------------------------------------ */

/** The stop of a job's workplace or place, if it has one. */
function placeStop(
  job: StopJob,
  preferences: PreferenceLists,
  owned: ReadonlyArray<string>,
): FitStop | undefined {
  const place = job.place.trim();
  const workplace = workplaceOfJob(job);
  const places = preferences.places.filter((item) => item.trim() !== '');
  if (!workplace) {
    return undefined;
  }
  if (preferences.workplaces.length > 0 && !preferences.workplaces.includes(workplace)) {
    const taken = listWords(preferences.workplaces.map((item) => workplaceWords[item]));
    return {
      kind: 'workplace',
      text: `This job is ${workplaceWords[workplace]}, and you take only ${taken} jobs.`,
    };
  }
  if (workplace === 'Remote') {
    const open = Countries.countriesIn(place);
    return owned.length > 0 &&
      open.length > 0 &&
      !open.some((country) => Countries.covers(owned, country))
      ? {
          kind: 'place',
          text: `This remote job is open in ${listWords(open)}, and you can work in ${listWords(owned)}.`,
        }
      : undefined;
  }
  return place !== '' && places.length > 0 && !Places.matchesAnyPlace(place, places)
    ? {
        kind: 'place',
        text: `This job is ${workplaceWords[workplace]} in ${place}, which is not one of your places.`,
      }
    : undefined;
}

/** The stop of a right to work that the posting asks for and the owner lacks, if it has one. */
function authorizationStop(job: StopJob, owned: ReadonlyArray<string>): FitStop | undefined {
  if (owned.length === 0) {
    return undefined;
  }
  const asked = askedAuthorization(job.posting);
  return asked.countries.length > 0 &&
    !asked.countries.some((country) => Countries.covers(owned, country))
    ? {
        kind: 'authorization',
        text: `The posting asks for the right to work in ${listWords(asked.countries)}, and you can work in ${listWords(owned)}: “${asked.quote}”`,
      }
    : undefined;
}

/** The stop of a posting that does not sponsor, when the owner needs a sponsor. */
function sponsorshipStop(job: StopJob, preferences: PreferenceLists): FitStop | undefined {
  const quote = preferences.needsSponsorship ? noSponsorshipQuote(job.posting) : '';
  return quote
    ? {
        kind: 'sponsorship',
        text: `You need a visa sponsor, and the posting says it does not sponsor: “${quote}”`,
      }
    : undefined;
}

/** The stop of pay whose top is below the floor, in the floor's currency. */
function payStop(job: StopJob, preferences: PreferenceLists): FitStop | undefined {
  if (preferences.payFloor <= 0) {
    return undefined;
  }
  const pay = payOfField(job.pay) ?? payOfText(job.posting);
  return pay?.yearly && pay.currency === preferences.payCurrency && pay.top < preferences.payFloor
    ? {
        kind: 'pay',
        text: `The pay tops out at ${money.format(pay.top)} ${pay.currency} a year, below your floor of ${money.format(preferences.payFloor)} ${preferences.payCurrency}.`,
      }
    : undefined;
}

/**
 * The hard stops that a job fails, by the preferences:
 *
 * - **workplace**: the job is remote, hybrid or on-site, and the owner does
 *   not take that kind;
 * - **place**: an on-site or hybrid job's place names none of the owner's
 *   places, or a remote job's place names only countries the owner cannot
 *   work in;
 * - **authorization**: the posting asks for the right to work in a country
 *   the owner does not name;
 * - **sponsorship**: the owner needs a visa sponsor and the posting says it
 *   does not sponsor;
 * - **pay**: the top of the yearly pay, in the currency of the floor, is
 *   below the floor.
 */
export function hardStopsOf(job: StopJob, preferences: PreferenceLists): ReadonlyArray<FitStop> {
  const owned = Countries.ownedCountries(
    preferences.authorizedIn.filter((item) => item.trim() !== ''),
  );
  return [
    placeStop(job, preferences, owned),
    authorizationStop(job, owned),
    sponsorshipStop(job, preferences),
    payStop(job, preferences),
  ].flatMap((stop) => (stop ? [{ kind: stop.kind, text: fitted(stop.text) }] : []));
}
