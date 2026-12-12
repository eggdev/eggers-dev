import type { Workplace } from '@repo/jobs/contract/applications';
import type { OpeningSortColumn } from '@repo/jobs/contract/board-search';
import type { CompanySizeBand } from '@repo/jobs/contract/company-metadata';

export type DiscoveryView = 'companies' | 'jobs';
export type CompanyLens = 'all' | 'fresh' | 'high-fit' | 'watching' | 'live';
export type CompanySizeFilter = 'all' | CompanySizeBand;
export type CompanyPostedFilter = 'any' | '24h' | '7d' | '30d';
export type CompanyWorkplaceFilter = 'all' | Workplace;
export type SortColumn = 'activity' | 'company' | 'size' | 'roles' | 'newest' | 'fit';
export type SortOrder = 'asc' | 'desc';

export type CompanyFilters = {
  readonly lens: CompanyLens;
  readonly query: string;
  readonly size: CompanySizeFilter;
  readonly posted: CompanyPostedFilter;
  readonly workplace: CompanyWorkplaceFilter;
  readonly softwareOnly: boolean;
  readonly hasPay: boolean;
  readonly sortBy: SortColumn;
  readonly sortDir: SortOrder;
};

export const emptyCompanyFilters: CompanyFilters = {
  lens: 'all',
  query: '',
  size: 'all',
  posted: 'any',
  workplace: 'all',
  softwareOnly: false,
  hasPay: false,
  sortBy: 'activity',
  sortDir: 'desc',
};

export const discoveryViews: ReadonlyArray<{
  readonly id: DiscoveryView;
  readonly label: string;
}> = [
  { id: 'companies', label: 'Companies' },
  { id: 'jobs', label: 'Available jobs' },
];

export const companyLenses: ReadonlyArray<{ readonly id: CompanyLens; readonly label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'fresh', label: 'Fresh SWE' },
  { id: 'high-fit', label: 'High Fit' },
  { id: 'watching', label: 'Watching' },
  { id: 'live', label: 'Live boards' },
];

export const sizeFilterOptions: ReadonlyArray<{
  readonly value: CompanySizeFilter;
  readonly label: string;
}> = [
  { value: 'all', label: 'All sizes' },
  { value: 'startup', label: 'Startup (<100)' },
  { value: 'growth', label: 'Growth (100–499)' },
  { value: 'midsize', label: 'Mid-size (500–1,999)' },
  { value: 'enterprise', label: 'Enterprise (2k+)' },
  { value: 'unknown', label: 'Size unknown' },
];

export const postedFilterOptions: ReadonlyArray<{
  readonly value: CompanyPostedFilter;
  readonly label: string;
}> = [
  { value: 'any', label: 'Any date' },
  { value: '24h', label: 'Last 24h' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
];

export const workplaceFilterOptions: ReadonlyArray<{
  readonly value: CompanyWorkplaceFilter;
  readonly label: string;
}> = [
  { value: 'all', label: 'All workplaces' },
  { value: 'Remote', label: 'Remote' },
  { value: 'Hybrid', label: 'Hybrid' },
  { value: 'On-site', label: 'On-site' },
];

export type CompanySortOption = `${SortColumn}:${SortOrder}`;

export const sortFilterOptions: ReadonlyArray<{
  readonly value: CompanySortOption;
  readonly label: string;
}> = [
  { value: 'activity:desc', label: 'Activity (default)' },
  { value: 'newest:desc', label: 'Newest SWE first' },
  { value: 'roles:desc', label: 'Most SWE roles' },
  { value: 'size:desc', label: 'Largest size first' },
  { value: 'size:asc', label: 'Smallest size first' },
  { value: 'fit:desc', label: 'Highest fit first' },
  { value: 'company:asc', label: 'Company A–Z' },
  { value: 'company:desc', label: 'Company Z–A' },
];

export type OpeningSortOption = `${OpeningSortColumn}:${SortOrder}`;

export const openingSortOptions: ReadonlyArray<{
  readonly value: OpeningSortOption;
  readonly label: string;
}> = [
  { value: 'newest:desc', label: 'Newest listed' },
  { value: 'newest:asc', label: 'Oldest listed' },
  { value: 'pay:desc', label: 'Highest pay' },
  { value: 'pay:asc', label: 'Lowest pay' },
  { value: 'company:asc', label: 'Company A–Z' },
  { value: 'title:asc', label: 'Role A–Z' },
];

export function sortOptionValue(sortBy: SortColumn, sortDir: SortOrder): CompanySortOption {
  const candidate: CompanySortOption = `${sortBy}:${sortDir}`;
  return sortFilterOptions.some((item) => item.value === candidate) ? candidate : 'activity:desc';
}

export function openingSortOptionValue(
  sortBy: OpeningSortColumn,
  sortDir: SortOrder,
): OpeningSortOption {
  const candidate: OpeningSortOption = `${sortBy}:${sortDir}`;
  return openingSortOptions.some((item) => item.value === candidate) ? candidate : 'newest:desc';
}

export function parseSortOption(value: string): {
  readonly sortBy: SortColumn;
  readonly sortDir: SortOrder;
} {
  const matched = sortFilterOptions.find((item) => item.value === value)?.value ?? 'activity:desc';
  const [col, dir] = matched.split(':');
  const sortColumns: ReadonlyArray<SortColumn> = [
    'activity',
    'newest',
    'roles',
    'size',
    'fit',
    'company',
  ];
  const sortBy = sortColumns.find((item) => item === col);
  return {
    sortBy: sortBy ?? 'activity',
    sortDir: dir === 'asc' ? 'asc' : 'desc',
  };
}

export function parseOpeningSortOption(value: string): {
  readonly sortBy: OpeningSortColumn;
  readonly sortDir: SortOrder;
} {
  const matched = openingSortOptions.find((item) => item.value === value)?.value ?? 'newest:desc';
  const [col, dir] = matched.split(':');
  const columns: ReadonlyArray<OpeningSortColumn> = ['newest', 'company', 'title', 'pay'];
  const sortBy = columns.find((item) => item === col);
  return {
    sortBy: sortBy ?? 'newest',
    sortDir: dir === 'asc' ? 'asc' : 'desc',
  };
}

const shortDate = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});
const fullDate = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

export function relativeAge(iso: string, now: number): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) {
    return '—';
  }
  const diff = Math.max(0, now - ms);
  const hours = Math.floor(diff / 3_600_000);
  if (hours < 1) {
    return `${Math.max(1, Math.floor(diff / 60_000))}m ago`;
  }
  if (hours < 24) {
    return `${hours}h ago`;
  }
  const days = Math.floor(hours / 24);
  if (days < 14) {
    return `${days}d ago`;
  }
  return new Date(ms).getUTCFullYear() === new Date(now).getUTCFullYear()
    ? shortDate.format(ms)
    : fullDate.format(ms);
}

export function formatUtcDate(iso: string): string {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? fullDate.format(ms) : 'Unknown';
}

export function nextSortState(
  currentBy: SortColumn,
  currentDir: SortOrder,
  clicked: SortColumn,
): { readonly sortBy: SortColumn; readonly sortDir: SortOrder } {
  if (currentBy === clicked) {
    return { sortBy: clicked, sortDir: currentDir === 'desc' ? 'asc' : 'desc' };
  }
  return { sortBy: clicked, sortDir: clicked === 'company' ? 'asc' : 'desc' };
}

export function nextOpeningSortState(
  currentBy: OpeningSortColumn,
  currentDir: SortOrder,
  clicked: OpeningSortColumn,
): { readonly sortBy: OpeningSortColumn; readonly sortDir: SortOrder } {
  if (currentBy === clicked) {
    return { sortBy: clicked, sortDir: currentDir === 'desc' ? 'asc' : 'desc' };
  }
  const defaultDir = clicked === 'company' || clicked === 'title' ? 'asc' : 'desc';
  return { sortBy: clicked, sortDir: defaultDir };
}
