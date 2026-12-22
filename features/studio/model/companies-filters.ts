import type { Workplace } from '@repo/jobs/contract/applications';
import type { OpeningSortColumn } from '@repo/jobs/contract/board-search';
import type { CompanySizeBand } from '@repo/jobs/contract/company-metadata';

export type CompanyLens = 'all' | 'fresh' | 'high-fit' | 'watching' | 'live';
type CompanySizeFilter = 'all' | CompanySizeBand;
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
