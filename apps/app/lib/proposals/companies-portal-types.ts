export const sampleNow = Date.parse('2026-12-11T16:00:00Z');

const hourMs = 3_600_000;
const dayMs = 86_400_000;

export type SizeBand = 'startup' | 'growth' | 'midsize' | 'enterprise' | 'unknown';
export type RoleTrack = 'fullstack' | 'backend' | 'frontend' | 'ai' | 'platform';
type Workplace = 'Remote' | 'Hybrid' | 'On-site' | '';
export type PostedWindow = '' | 'day' | 'week' | 'month';
export type CompanyStatus = 'board' | 'other-ats' | 'careers-page' | 'not-found';
export type AtsProvider = 'Greenhouse' | 'Ashby' | 'Lever' | 'Workday' | 'Rippling' | '';

export type SampleOpening = {
  readonly id: string;
  readonly companyId: string;
  readonly title: string;
  readonly department: string;
  readonly track: RoleTrack;
  readonly place: string;
  readonly workplace: Workplace;
  readonly postedAt: string;
  readonly pay: string;
  readonly fitScore?: number;
  readonly fitRecommendation?: 'Apply' | 'Maybe' | '';
  readonly matchedTech: ReadonlyArray<string>;
  readonly initialInJobs?: boolean;
  readonly stageLabel?: string;
  readonly url: string;
};

export type SampleCompany = {
  readonly id: string;
  readonly name: string;
  readonly domain: string;
  readonly careers: string;
  readonly status: CompanyStatus;
  readonly provider: AtsProvider;
  readonly sizeBand: SizeBand;
  readonly employeesLabel: string;
  readonly sizeSource: string;
  readonly hq: string;
  readonly sector: string;
  readonly totalOpenings: number;
  readonly sweOpenings: number;
  readonly newestSweAt: string;
  readonly workplaces: ReadonlyArray<'Remote' | 'Hybrid' | 'On-site'>;
  readonly bestFitScore?: number;
  readonly fitGrade?: string;
  readonly payRangeSummary?: string;
  readonly initialWatched: boolean;
  readonly trackedCount: number;
};

export type PortalFilter = {
  readonly query: string;
  readonly size: SizeBand | '';
  readonly posted: PostedWindow;
  readonly workplace: string;
  readonly sweOnly: boolean;
  readonly track: RoleTrack | '';
  readonly watchedOnly: boolean;
};

export const emptyPortalFilter: PortalFilter = {
  query: '',
  size: '',
  posted: '',
  workplace: '',
  sweOnly: true,
  track: '',
  watchedOnly: false,
};

export const sizeBands: ReadonlyArray<{ readonly value: SizeBand | ''; readonly label: string }> = [
  { value: '', label: 'All sizes' },
  { value: 'startup', label: 'Startup (<100)' },
  { value: 'growth', label: 'Growth (100–500)' },
  { value: 'midsize', label: 'Mid-size (500–2k)' },
  { value: 'enterprise', label: 'Enterprise (2k+)' },
  { value: 'unknown', label: 'Size unknown' },
];

export const postedWindows: ReadonlyArray<{
  readonly value: PostedWindow;
  readonly label: string;
}> = [
  { value: '', label: 'Any date' },
  { value: 'day', label: 'Last 24 hours' },
  { value: 'week', label: 'Last 7 days' },
  { value: 'month', label: 'Last 30 days' },
];

export const roleTracks: ReadonlyArray<{ readonly value: RoleTrack | ''; readonly label: string }> =
  [
    { value: '', label: 'All SWE' },
    { value: 'fullstack', label: 'Full-stack' },
    { value: 'ai', label: 'AI / ML' },
    { value: 'backend', label: 'Backend' },
    { value: 'frontend', label: 'Frontend' },
    { value: 'platform', label: 'Platform' },
  ];

export const workplaceOptions: ReadonlyArray<{ readonly value: string; readonly label: string }> = [
  { value: '', label: 'All workplaces' },
  { value: 'Remote', label: 'Remote' },
  { value: 'Hybrid', label: 'Hybrid' },
  { value: 'On-site', label: 'On-site' },
];

export const sizeLabels: Record<SizeBand, string> = {
  startup: 'Startup · <100',
  growth: 'Growth · 100–500',
  midsize: 'Mid-size · 500–2k',
  enterprise: 'Enterprise · 2k+',
  unknown: 'Size unknown',
};

export const sizeGroupTitles: Record<SizeBand, string> = {
  startup: 'Startup (<100 employees)',
  growth: 'Growth (100–500 employees)',
  midsize: 'Mid-size (500–2,000 employees)',
  enterprise: 'Enterprise (2,000+ employees)',
  unknown: 'Size unknown (headcount unverified)',
};

const windowSpans: Record<Exclude<PostedWindow, ''>, number> = {
  day: dayMs,
  week: 7 * dayMs,
  month: 30 * dayMs,
};

export function hoursAgoIso(hours: number): string {
  return new Date(sampleNow - hours * hourMs).toISOString();
}

export function relativeAge(iso: string, now: number = sampleNow): string {
  if (!iso) {
    return 'No live dates';
  }
  const diff = Math.max(0, now - Date.parse(iso));
  if (diff < hourMs) {
    return `${Math.max(1, Math.round(diff / 60_000))}m ago`;
  }
  if (diff < dayMs) {
    return `${Math.round(diff / hourMs)}h ago`;
  }
  return `${Math.round(diff / dayMs)}d ago`;
}

export function withinWindow(iso: string, period: PostedWindow, now: number = sampleNow): boolean {
  if (!period) {
    return true;
  }
  if (!iso) {
    return false;
  }
  const time = Date.parse(iso);
  if (!Number.isFinite(time) || time > now) {
    return false;
  }
  return now - time <= windowSpans[period];
}

export function sizeDisplay(company: Pick<SampleCompany, 'sizeBand' | 'employeesLabel'>): string {
  if (company.employeesLabel === 'Unknown') {
    return sizeLabels[company.sizeBand];
  }
  return `${sizeLabels[company.sizeBand]} (${company.employeesLabel})`;
}

export function atsDisplay(
  company: Pick<SampleCompany, 'status' | 'provider' | 'sweOpenings' | 'totalOpenings'>,
  withCounts = false,
): string {
  if (company.status === 'board') {
    return withCounts
      ? `${company.provider} · ${company.sweOpenings} SWE / ${company.totalOpenings} open`
      : company.provider;
  }
  if (company.status === 'other-ats') {
    return `${company.provider} (external)`;
  }
  return 'No public ATS';
}
