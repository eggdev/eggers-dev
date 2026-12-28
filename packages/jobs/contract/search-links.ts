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

type WarmPathJob = {
  readonly company: string;
  readonly title: string;
};

type WarmPathLink = {
  readonly id: 'hiring-manager' | 'team-engineers' | 'recruiters';
  readonly label: string;
  readonly href: string;
  readonly detail: string;
};

const warmPathDomainKeywords: ReadonlyArray<readonly [RegExp, string]> = [
  [/\b(?:ai|artificial intelligence)\b/iu, 'AI'],
  [/\b(?:ml|machine learning)\b/iu, 'ML'],
  [/\bplatform\b/iu, 'Platform'],
  [/\bproduct\b/iu, 'Product'],
  [/\b(?:infrastructure|infra)\b/iu, 'Infrastructure'],
  [/\bmobile\b/iu, 'Mobile'],
  [/\bdata\b/iu, 'Data'],
  [/\bsecurity\b/iu, 'Security'],
  [/\bsystems?\b/iu, 'Systems'],
  [/\b(?:frontend|front-end)\b/iu, 'Frontend'],
  [/\b(?:backend|back-end)\b/iu, 'Backend'],
  [/\bcloud\b/iu, 'Cloud'],
  [/\bpayments?\b/iu, 'Payments'],
  [/\bsearch\b/iu, 'Search'],
];

const hiringManagerTitles = [
  'Engineering Manager',
  'Director of Engineering',
  'VP of Engineering',
  'Head of Engineering',
] as const;

const teamEngineerBaseTitles = [
  'Staff Software Engineer',
  'Principal Engineer',
  'Senior Software Engineer',
] as const;

const recruiterTitles = [
  'Technical Recruiter',
  'Engineering Recruiter',
  'Talent Acquisition',
] as const;

const roleNoiseWords = new Set([
  'senior',
  'sr',
  'sr.',
  'staff',
  'principal',
  'lead',
  'distinguished',
  'founding',
  'junior',
  'jr',
  'jr.',
  'associate',
  'entry',
  'mid',
  'remote',
  'hybrid',
  'onsite',
  'on-site',
  'full-time',
  'fulltime',
  'part-time',
  'contract',
  'us',
  'usa',
  'uk',
  'eu',
  'canada',
  'emea',
  'apac',
  'ii',
  'iii',
  'iv',
  'v',
]);

const nonIcRoleRe = /\b(?:manager|director|vp|vice president|head|chief|recruiter|talent)\b/iu;
const levelTokenRe = /^(?:l\d|ic\d|e\d|p\d|m\d|\d+)$/iu;

function extractDomainKeyword(title: string, company: string): string {
  const companyLow = company.toLowerCase();
  for (const [pattern, keyword] of warmPathDomainKeywords) {
    if (pattern.test(title) && !companyLow.includes(keyword.toLowerCase())) {
      return keyword;
    }
  }
  return '';
}

function stripCompanyTokens(text: string, company: string): string {
  const companyWords = company
    .toLowerCase()
    .split(/[^a-z0-9]+/u)
    .filter((word) => word.length >= 2);
  if (companyWords.length === 0) {
    return text;
  }
  const companySet = new Set(companyWords);
  return text
    .split(/\s+/u)
    .filter((token) => !companySet.has(token.toLowerCase().replaceAll(/[^a-z0-9]/gu, '')))
    .join(' ');
}

function sanitizeTerm(raw: string): string {
  return raw.replaceAll('"', '').replaceAll(/\s+/gu, ' ').trim();
}

function cleanRoleKeywordOf(title: string, company: string, domain: string): string {
  const withoutParens = title
    .replaceAll(/\([^)]*\)/gu, ' ')
    .replaceAll(/\[[^\]]*\]/gu, ' ')
    .split(/\s+[-|—–]\s+/u)[0];
  const primary = sanitizeTerm(withoutParens ?? '');
  if (!primary || nonIcRoleRe.test(primary)) {
    return '';
  }
  const firstSegment =
    primary
      .split(/[,/]/u)
      .map((segment) => sanitizeTerm(stripCompanyTokens(segment, company)))
      .find(Boolean) ?? '';
  const kept = firstSegment
    .split(/\s+/u)
    .map((word) => word.replaceAll(/^[^a-zA-Z0-9+#.-]+|[^a-zA-Z0-9+#.-]+$/gu, ''))
    .filter((word) => {
      if (!word) {
        return false;
      }
      const low = word.toLowerCase();
      return !roleNoiseWords.has(low) && !levelTokenRe.test(low);
    })
    .slice(0, 4);
  const phrase = kept.join(' ');
  const generic =
    phrase.toLowerCase() === 'software engineer' || phrase.toLowerCase() === 'engineer';
  const candidate = generic && domain ? `${domain} Engineer` : phrase;
  if (
    !candidate ||
    teamEngineerBaseTitles.some((base) => base.toLowerCase() === candidate.toLowerCase())
  ) {
    return '';
  }
  return candidate;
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

/**
 * Returns targeted LinkedIn people-search links via Google for finding a warm
 * intro path at the job's company, or an empty list when company is blank.
 */
export function warmPathLinksOf(job: WarmPathJob): ReadonlyArray<WarmPathLink> {
  const company = sanitizeTerm(job.company);
  if (!company) {
    return [];
  }
  const title = sanitizeTerm(job.title);
  const domain = extractDomainKeyword(title, company);
  const roleKeyword = cleanRoleKeywordOf(title, company, domain);

  const hmQuery = [
    'site:linkedin.com/in',
    `"${company}"`,
    domain ? `"${domain}"` : '',
    quotedGroup(hiringManagerTitles),
  ]
    .filter(Boolean)
    .join(' ');

  const teamTitles = roleKeyword
    ? [...teamEngineerBaseTitles, roleKeyword]
    : teamEngineerBaseTitles;
  const teamQuery = ['site:linkedin.com/in', `"${company}"`, quotedGroup(teamTitles)].join(' ');

  const recruiterQuery = [
    'site:linkedin.com/in',
    `"${company}"`,
    quotedGroup(recruiterTitles),
  ].join(' ');

  return [
    {
      id: 'hiring-manager',
      label: 'Find hiring manager',
      href: googleSearchUrl({ q: hmQuery }),
      detail: `Search LinkedIn for engineering managers or directors at ${company}`,
    },
    {
      id: 'team-engineers',
      label: 'Find team engineers',
      href: googleSearchUrl({ q: teamQuery }),
      detail: `Search LinkedIn for engineers on the team at ${company}`,
    },
    {
      id: 'recruiters',
      label: 'Find recruiters',
      href: googleSearchUrl({ q: recruiterQuery }),
      detail: `Search LinkedIn for technical recruiters at ${company}`,
    },
  ];
}
