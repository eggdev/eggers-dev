import type { Workplace } from '@repo/jobs/contract/applications';
import type { OpeningSortColumn } from '@repo/jobs/contract/board-search';

export type CompanyPostedFilter = 'any' | '24h' | '7d' | '30d';
export type CompanyWorkplaceFilter = 'all' | Workplace;
export type SortOrder = 'asc' | 'desc';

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
