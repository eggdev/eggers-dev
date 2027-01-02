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
export const sampleOnlyMessage = (label: string) =>
  `This demo can only save sample wording for the ${label}. Restore the source or use the sample rewrite.`;
export const refusedSampleDraft =
  'Built the Oregon marina permit search platform indexing 41,000 permits on Kubernetes with sub-90ms SQLite FTS5 search.';

export const sampleHeader = {
  name: 'Mina Reed',
  contact: ['Salem, OR', 'mina@example.org', 'mina.example.org', 'code.example.org/mina'],
  summary:
    'Lead Software Engineer and technical co-founder at Birch Signal, and former Director of Software Engineering at Lumen Vale. Previously Senior Software Engineer on KFM.example and Circuit Pass, with software engineering roles since Jun 2018.',
  summaryRewrite:
    'Technical co-founder and Lead Software Engineer at Birch Signal, previously Director of Software Engineering at Lumen Vale and Senior Software Engineer on KFM.example and Circuit Pass, shipping production software since Jun 2018.',
  summarySourceLabel: 'Profile headline, pitch, and role timeline (Jun 2018)',
  summarySource: {
    id: 'profile-identity',
    title: 'Profile identity & role timeline',
    metaParts: ['Owner profile', 'Earliest engineering role: Jun 2018'],
    excerpt:
      'Co-Founder & Lead Software Engineer at Birch Signal (May 2023 – Present); former Director of Software Engineering at Lumen Vale (Jul 2024 – Sep 2026); Senior Software Engineer on KFM.example & Circuit Pass (Jan 2021 – Jul 2024); software engineering roles since Jun 2018.',
    studioPath:
      '/gallery/proposal-resume-workbench?evidence=profile&from=%2Fstudio%2Fprofile%2Fresume&line=summary-main#profile-identity',
    openLabel: 'Open profile timeline in Studio',
  } satisfies SourceCitation,
} as const;

export const initialRoles: ReadonlyArray<SampleRole> = [
  {
    id: 'birch-signal',
    title: 'Co-Founder & Lead Software Engineer',
    employer: 'Birch Signal',
    dates: 'May 2023 – Present',
    startKey: '2023-05',
    endKey: '9999-99',
    active: true,
    priority: 'primary',
    bullets: [
      {
        id: 'bs-1',
        roleId: 'birch-signal',
        legacyLabel: 'Result 1',
        text: 'Built the Oregon marina permit search platform indexing 18,600+ permits and monthly mooring fees with sub-90ms SQLite FTS5 search.',
        rewriteText:
          'Architected an Oregon marina analytics platform covering 18,600+ permits and monthly fee statements, keeping full-text vessel search under 90ms.',
        factId: 'fact-14',
        factNumber: 14,
        factText:
          'Birch Signal indexes 18,600+ Oregon marina permits and monthly mooring fees with SQLite FTS5 search under 90ms.',
        projectId: 'port-permit-search',
        projectTitle: 'Marina permit search',
      },
      {
        id: 'bs-2',
        roleId: 'birch-signal',
        legacyLabel: 'Action 2',
        text: 'Shipped shared web and Expo iOS builds from one monorepo with strict Stripe subscription webhooks, read-only ops guards, and automated Playwright + simulator verification.',
        rewriteText:
          'Delivered web and Expo iOS apps from a single TypeScript monorepo backed by idempotent Stripe billing webhooks and automated browser + simulator checks.',
        factId: 'fact-19',
        factNumber: 19,
        factText:
          'Birch Signal ships web and Expo iOS from one monorepo with idempotent Stripe webhooks and automated verification.',
        projectId: 'multi-platform-stripe-billing',
        projectTitle: 'Multi-platform app & Stripe billing',
      },
    ],
    unusedFacts: [
      {
        id: 'fact-22',
        roleId: 'birch-signal',
        factNumber: 22,
        projectId: 'entity-resolution-pipeline',
        projectTitle: 'Entity resolution pipeline',
        text: 'Reconciled changes to vessel names across 2.3M monthly port records so operators could track a fleet across harbors.',
        draftedBullet:
          'Reconciled vessel name changes across 2.3M monthly port records for fleet reports.',
      },
      {
        id: 'fact-25',
        roleId: 'birch-signal',
        factNumber: 25,
        projectId: 'harbor-watchlists',
        projectTitle: 'Harbor watchlists',
        text: 'Added harbor alerts notifying operators within 15 minutes of new permit filings or 20% month-over-month fee increases.',
        draftedBullet:
          'Built harbor watchlist alerts notifying operators within 15 minutes of new marina filings or 20% monthly fee increases.',
      },
    ],
  },
  {
    id: 'lumen-vale',
    title: 'Director of Software Engineering',
    employer: 'Lumen Vale',
    dates: 'Jul 2024 – Sep 2026',
    startKey: '2024-07',
    endKey: '2026-09',
    active: false,
    priority: 'primary',
    bullets: [
      {
        id: 'lv-1',
        roleId: 'lumen-vale',
        legacyLabel: 'Result 3',
        text: 'Led internal software engineering for waterfront warehouses and distribution centers, replacing manual spreadsheet handoffs with audited TypeScript and Postgres services.',
        rewriteText:
          'Directed internal engineering for warehouses and distribution centers, replacing spreadsheet handoffs with audited TypeScript and Postgres workflows.',
        factId: 'fact-31',
        factNumber: 31,
        factText:
          'Served as Director of Software Engineering at Lumen Vale (Jul 2024 – Sep 2026), replacing spreadsheet handoffs with internal TypeScript/Postgres tools.',
        projectId: 'portfolio-operations-platform',
        projectTitle: 'Portfolio operations platform',
      },
      {
        id: 'lv-2',
        roleId: 'lumen-vale',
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
        roleId: 'lumen-vale',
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
    id: 'kitefern',
    title: 'Senior Software Engineer',
    employer: 'Kitefern Bros. Media (KFM Digital)',
    dates: 'Jan 2021 – Jul 2024',
    startKey: '2021-01',
    endKey: '2024-07',
    active: false,
    priority: 'early',
    bullets: [
      {
        id: 'kfm-1',
        roleId: 'kitefern',
        legacyLabel: 'Action 5',
        text: 'Engineered live game-night web experiences and Circuit Pass subscription flows on KFM.example serving peak playoff traffic with low-latency scoreboards and entitlement checks.',
        rewriteText:
          'Built live game-night web surfaces and Circuit Pass checkout flows on KFM.example for peak playoff traffic.',
        factId: 'fact-8',
        factNumber: 8,
        factText:
          'Built KFM.example live game-night web surfaces and Circuit Pass subscription flows at Kitefern Bros. Media (Jan 2021 – Jul 2024).',
        projectId: 'kfm-circuit-pass-web',
        projectTitle: 'KFM.example & Circuit Pass web',
      },
    ],
    unusedFacts: [
      {
        id: 'fact-11',
        roleId: 'kitefern',
        factNumber: 11,
        projectId: 'playoff-cls-core-web-vitals',
        projectTitle: 'Playoff CLS & Core Web Vitals',
        text: 'Eliminated scoreboard and ad-slot layout shift on live box-score pages during the 2023 KFM Playoffs.',
        draftedBullet:
          'Eliminated live box-score and ad-slot layout shift on KFM.example during the 2023 KFM Playoffs.',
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
      Number(a.priority === 'omit') - Number(b.priority === 'omit') ||
      Number(b.active) - Number(a.active) ||
      b.endKey.localeCompare(a.endKey) ||
      b.startKey.localeCompare(a.startKey) ||
      prioritySortRank[a.priority] - prioritySortRank[b.priority],
  );
}
