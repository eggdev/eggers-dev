/**
 * Builds pre-filled Google search links for the last 24 hours from the owner's
 * saved job-search preferences, covering major direct ATS boards and Google Jobs.
 */

const googleSearchBase = 'https://www.google.com/search';

const atsSiteClauses = [
  'site:boards.greenhouse.io',
  'site:job-boards.greenhouse.io',
  'site:jobs.lever.co',
  'site:jobs.eu.lever.co',
  'site:jobs.ashbyhq.com',
  'site:myworkdayjobs.com',
] as const;

const maxTitleTerms = 6;
const maxPlaceTerms = 4;

type SearchLinkPreferences = {
  readonly titleWords: ReadonlyArray<string>;
  readonly places: ReadonlyArray<string>;
  readonly remote: boolean;
};

type ExternalSearchLink = {
  readonly id: 'ats-boards' | 'google-jobs';
  readonly label: string;
  readonly href: string;
  readonly detail: string;
};

function sanitizeTerm(raw: string): string {
  return raw.replaceAll('"', '').replaceAll(/\s+/gu, ' ').trim();
}

function uniqueTerms(values: ReadonlyArray<string>, limit: number): ReadonlyArray<string> {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const value of values) {
    const cleaned = sanitizeTerm(value);
    if (!cleaned) {
      continue;
    }
    const key = cleaned.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    kept.push(cleaned);
    if (kept.length >= limit) {
      break;
    }
  }
  return kept;
}

function quotedGroup(terms: ReadonlyArray<string>): string {
  const quoted = terms.map((term) => `"${term}"`);
  return quoted.length === 1 ? (quoted[0] ?? '') : `(${quoted.join(' OR ')})`;
}

function locationTermsOf(places: ReadonlyArray<string>, remote: boolean): ReadonlyArray<string> {
  const kept = [...uniqueTerms(places, maxPlaceTerms)];
  if (remote && !kept.some((place) => place.toLowerCase() === 'remote')) {
    kept.push('remote');
  }
  return kept;
}

function googleSearchUrl(params: Readonly<globalThis.Record<string, string>>): string {
  const query = new URLSearchParams(params);
  return `${googleSearchBase}?${query.toString()}`;
}

/**
 * Returns 24-hour external search links derived from saved preferences, or an
 * empty list when the owner has set no title words yet.
 */
export function searchLinksOf(
  preferences: SearchLinkPreferences,
): ReadonlyArray<ExternalSearchLink> {
  const titleTerms = uniqueTerms(preferences.titleWords, maxTitleTerms);
  if (titleTerms.length === 0) {
    return [];
  }
  const titleClause = quotedGroup(titleTerms);
  const locations = locationTermsOf(preferences.places, preferences.remote);
  const locationClause = locations.length > 0 ? quotedGroup(locations) : '';
  const sitesClause = `(${atsSiteClauses.join(' OR ')})`;

  const atsQuery = [sitesClause, titleClause, locationClause].filter(Boolean).join(' ');
  const googleJobsQuery = [
    `(${titleTerms.map((term) => `"${term}"`).join(' OR ')})`,
    'jobs',
    locationClause,
  ]
    .filter(Boolean)
    .join(' ');

  return [
    {
      id: 'ats-boards',
      label: 'Search ATS boards (last 24h)',
      href: googleSearchUrl({ q: atsQuery, tbs: 'qdr:d' }),
      detail: 'Greenhouse, Lever, Ashby, and Workday postings from the last 24 hours',
    },
    {
      id: 'google-jobs',
      label: 'Search Google Jobs (last 24h)',
      href: googleSearchUrl({ q: googleJobsQuery, ibp: 'htl;jobs', tbs: 'qdr:d' }),
      detail: 'Google Jobs listings from the last 24 hours',
    },
  ];
}
