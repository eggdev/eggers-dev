export type NonOmitPriority = 'primary' | 'concurrent' | 'early';
export type RolePriority = NonOmitPriority | 'omit';

export type SourceCitation = {
  readonly id: string;
  readonly title: string;
  readonly metaParts: ReadonlyArray<string>;
  readonly excerpt: string;
  readonly studioPath: string;
  readonly openLabel: string;
};

export type SampleBullet = {
  readonly id: string;
  readonly roleId: string;
  readonly legacyLabel: string;
  readonly text: string;
  readonly rewriteText: string;
  readonly factId: string;
  readonly factNumber: number;
  readonly factText: string;
  readonly projectId: string;
  readonly projectTitle: string;
};

export type BankFactCandidate = {
  readonly id: string;
  readonly roleId: string;
  readonly factNumber: number;
  readonly projectId: string;
  readonly projectTitle: string;
  readonly text: string;
  readonly draftedBullet: string;
};

export type SampleRole = {
  readonly id: string;
  readonly title: string;
  readonly employer: string;
  readonly dates: string;
  readonly startKey: string;
  readonly endKey: string;
  readonly active: boolean;
  readonly priority: RolePriority;
  readonly bullets: ReadonlyArray<SampleBullet>;
  readonly unusedFacts: ReadonlyArray<BankFactCandidate>;
};

export const priorityOptions: ReadonlyArray<{
  readonly value: RolePriority;
  readonly label: string;
}> = [
  { value: 'primary', label: 'Primary role' },
  { value: 'concurrent', label: 'Parallel venture' },
  { value: 'early', label: 'Earlier career' },
  { value: 'omit', label: 'Omit from resume' },
];

export const priorityBadgeLabel: Readonly<globalThis.Record<RolePriority, string>> = {
  primary: 'Primary role',
  concurrent: 'Parallel venture',
  early: 'Earlier career',
  omit: 'Omitted',
};

export const summaryItemId = 'summary-main';
export const refusedSampleDraft =
  'Built the Texas TABC mixed-beverage intelligence platform indexing 41,000 permits on Kubernetes with sub-80ms SQLite FTS5 search.';

export const sampleHeader = {
  name: 'Brendan Eggers',
  contact: ['Austin, TX', 'brendan@eggers.dev', 'eggers.dev', 'github.com/eggdev'],
  summary:
    'Lead Software Engineer and technical co-founder at Bar Savvy, and former Director of Software Engineering at LV Collective. Previously Senior Software Engineer on NBA.com and League Pass, with software engineering roles since Mar 2017.',
  summaryRewrite:
    'Technical co-founder and Lead Software Engineer at Bar Savvy, previously Director of Software Engineering at LV Collective and Senior Software Engineer on NBA.com and League Pass, shipping production software since Mar 2017.',
  summarySourceLabel: 'Profile headline, pitch, and role timeline (Mar 2017)',
  summarySource: {
    id: 'profile-identity',
    title: 'Profile identity & role timeline',
    metaParts: ['Owner profile', 'Earliest engineering role: Mar 2017'],
    excerpt:
      'Co-Founder & Lead Software Engineer at Bar Savvy (Aug 2023 – Present); former Director of Software Engineering at LV Collective (Oct 2024 – Dec 2026); Senior Software Engineer on NBA.com & League Pass (Mar 2022 – Oct 2024); software engineering roles since Mar 2017.',
    studioPath:
      '/gallery/proposal-resume-workbench?evidence=profile&from=%2Fstudio%2Fprofile%2Fresume&line=summary-main#profile-identity',
    openLabel: 'Open profile timeline in Studio',
  } satisfies SourceCitation,
} as const;

export const initialRoles: ReadonlyArray<SampleRole> = [
  {
    id: 'bar-savvy',
    title: 'Co-Founder & Lead Software Engineer',
    employer: 'Bar Savvy',
    dates: 'Aug 2023 – Present',
    startKey: '2023-08',
    endKey: '9999-99',
    active: true,
    priority: 'primary',
    bullets: [
      {
        id: 'bs-1',
        roleId: 'bar-savvy',
        legacyLabel: 'Result 1',
        text: 'Built the Texas TABC mixed-beverage intelligence platform indexing 26,400+ permits and monthly gross-receipts filings with sub-80ms SQLite FTS5 search.',
        rewriteText:
          'Architected a Texas TABC mixed-beverage analytics platform covering 26,400+ permits and monthly tax filings, keeping full-text venue search under 80ms.',
        factId: 'fact-14',
        factNumber: 14,
        factText:
          'Bar Savvy indexes 26,400+ Texas TABC permits and monthly mixed-beverage receipts with SQLite FTS5 search under 80ms.',
        projectId: 'tabc-market-intelligence',
        projectTitle: 'TABC market intelligence engine',
      },
      {
        id: 'bs-2',
        roleId: 'bar-savvy',
        legacyLabel: 'Action 2',
        text: 'Shipped shared web and Expo iOS builds from one monorepo with strict Stripe subscription webhooks, read-only ops guards, and automated Playwright + simulator verification.',
        rewriteText:
          'Delivered web and Expo iOS apps from a single TypeScript monorepo backed by idempotent Stripe billing webhooks and automated browser + simulator checks.',
        factId: 'fact-19',
        factNumber: 19,
        factText:
          'Bar Savvy ships web and Expo iOS from one monorepo with idempotent Stripe webhooks and automated verification.',
        projectId: 'multi-platform-stripe-billing',
        projectTitle: 'Multi-platform app & Stripe billing',
      },
    ],
    unusedFacts: [
      {
        id: 'fact-22',
        roleId: 'bar-savvy',
        factNumber: 22,
        projectId: 'entity-resolution-pipeline',
        projectTitle: 'Entity resolution pipeline',
        text: 'Reconciled DBA name drift across 1.8M historical monthly TABC tax rows so multi-location hospitality groups roll up accurately.',
        draftedBullet:
          'Reconciled DBA name changes across 1.8M historical TABC monthly tax rows for multi-venue hospitality rollups.',
      },
      {
        id: 'fact-25',
        roleId: 'bar-savvy',
        factNumber: 25,
        projectId: 'territory-watchlists',
        projectTitle: 'Territory watchlists',
        text: 'Added saved territory alerts notifying beverage reps within 15 minutes of new permit filings or 20% month-over-month sales swings.',
        draftedBullet:
          'Built territory watchlist alerts notifying reps within 15 minutes of new TABC filings or 20% monthly revenue swings.',
      },
    ],
  },
  {
    id: 'lv-collective',
    title: 'Director of Software Engineering',
    employer: 'LV Collective',
    dates: 'Oct 2024 – Dec 2026',
    startKey: '2024-10',
    endKey: '2026-12',
    active: false,
    priority: 'primary',
    bullets: [
      {
        id: 'lv-1',
        roleId: 'lv-collective',
        legacyLabel: 'Result 3',
        text: 'Led internal software engineering across student-housing and multifamily development operations, replacing manual spreadsheet handoffs with audited TypeScript and Postgres services.',
        rewriteText:
          'Directed internal engineering for multifamily and student-housing operations, replacing spreadsheet handoffs with audited TypeScript and Postgres workflows.',
        factId: 'fact-31',
        factNumber: 31,
        factText:
          'Served as Director of Software Engineering at LV Collective (Oct 2024 – Dec 2026), replacing spreadsheet handoffs with internal TypeScript/Postgres tools.',
        projectId: 'portfolio-operations-platform',
        projectTitle: 'Portfolio operations platform',
      },
      {
        id: 'lv-2',
        roleId: 'lv-collective',
        legacyLabel: 'Result 4',
        text: 'Automated lease-up, construction draw, and vendor budget reporting across 12 active properties so asset managers reviewed weekly variances from one live ledger instead of reconciling 4 separate exports.',
        rewriteText:
          'Unified lease-up, construction draw, and vendor budget reporting across 12 properties into one live variance ledger, eliminating 4 manual weekly exports.',
        factId: 'fact-34',
        factNumber: 34,
        factText:
          'Unified weekly lease-up, construction draw, and budget variance reporting across 12 properties, replacing 4 separate manual exports.',
        projectId: 'property-variance-ledger',
        projectTitle: 'Property variance ledger',
      },
    ],
    unusedFacts: [
      {
        id: 'fact-37',
        roleId: 'lv-collective',
        factNumber: 37,
        projectId: 'sso-role-permissions',
        projectTitle: 'SSO & role permissions',
        text: 'Enforced Microsoft Entra SSO and property-scoped RBAC across internal financial reporting tools.',
        draftedBullet:
          'Rolled out Microsoft Entra SSO and property-scoped role permissions across internal financial reporting services.',
      },
    ],
  },
  {
    id: 'wbd-nba',
    title: 'Senior Software Engineer',
    employer: 'Warner Bros. Discovery (NBA Digital)',
    dates: 'Mar 2022 – Oct 2024',
    startKey: '2022-03',
    endKey: '2024-10',
    active: false,
    priority: 'early',
    bullets: [
      {
        id: 'nba-1',
        roleId: 'wbd-nba',
        legacyLabel: 'Action 5',
        text: 'Engineered live game-night web experiences and League Pass subscription flows on NBA.com serving peak playoff traffic with low-latency scoreboards and entitlement checks.',
        rewriteText:
          'Built live game-night web surfaces and League Pass checkout flows on NBA.com for peak playoff traffic.',
        factId: 'fact-8',
        factNumber: 8,
        factText:
          'Built NBA.com live game-night web surfaces and League Pass subscription flows at Warner Bros. Discovery (Mar 2022 – Oct 2024).',
        projectId: 'nba-league-pass-web',
        projectTitle: 'NBA.com & League Pass web',
      },
    ],
    unusedFacts: [
      {
        id: 'fact-11',
        roleId: 'wbd-nba',
        factNumber: 11,
        projectId: 'playoff-cls-core-web-vitals',
        projectTitle: 'Playoff CLS & Core Web Vitals',
        text: 'Eliminated scoreboard and ad-slot layout shift on live box-score pages during the 2024 NBA Playoffs.',
        draftedBullet:
          'Eliminated live box-score and ad-slot layout shift on NBA.com during the 2024 NBA Playoffs.',
      },
    ],
  },
];

function bankProjectPath(projectId: string, factId: string, returnLineId: string): string {
  return `/gallery/proposal-resume-workbench?evidence=bank&project=${encodeURIComponent(projectId)}&fact=${encodeURIComponent(factId)}&from=%2Fstudio%2Fprofile%2Fresume&line=${encodeURIComponent(returnLineId)}#${encodeURIComponent(factId)}`;
}

export function citationForBullet(
  role: SampleRole,
  bullet: SampleBullet,
  returnLineId = bullet.id,
): SourceCitation {
  return {
    id: bullet.factId,
    title: `Fact ${bullet.factNumber} (${role.employer})`,
    metaParts: [bullet.projectTitle, role.dates],
    excerpt: bullet.factText,
    studioPath: bankProjectPath(bullet.projectId, bullet.factId, returnLineId),
    openLabel: `Open ${bullet.projectTitle} in bank`,
  };
}

export function citationForCandidate(
  role: SampleRole,
  fact: BankFactCandidate,
  returnLineId = `candidate-${fact.id}`,
): SourceCitation {
  return {
    id: fact.id,
    title: `Fact ${fact.factNumber} (${role.employer})`,
    metaParts: [fact.projectTitle, role.dates],
    excerpt: fact.text,
    studioPath: bankProjectPath(fact.projectId, fact.id, returnLineId),
    openLabel: `Open ${fact.projectTitle} in bank`,
  };
}

const prioritySortRank: Readonly<globalThis.Record<RolePriority, number>> = {
  primary: 0,
  concurrent: 1,
  early: 2,
  omit: 3,
};

export function orderRolesForResume(roles: ReadonlyArray<SampleRole>): ReadonlyArray<SampleRole> {
  return roles.toSorted(
    (a, b) =>
      prioritySortRank[a.priority] - prioritySortRank[b.priority] ||
      Number(b.active) - Number(a.active) ||
      b.endKey.localeCompare(a.endKey) ||
      b.startKey.localeCompare(a.startKey),
  );
}
