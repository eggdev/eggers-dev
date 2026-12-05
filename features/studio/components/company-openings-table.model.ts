import type { CompanyOpeningRow } from '@features/studio/components/company-openings-table';

export const openingOrders = [
  { value: 'newest', label: 'Newest listed' },
  { value: 'oldest', label: 'Oldest listed' },
  { value: 'title', label: 'Title A–Z' },
] as const;

type OpeningOrder = (typeof openingOrders)[number]['value'];
export type OpeningFilters = {
  readonly keyword: string;
  readonly department: string;
  readonly workplace: string;
  readonly order: OpeningOrder;
};

export const emptyOpeningFilters: OpeningFilters = {
  keyword: '',
  department: '',
  workplace: '',
  order: 'newest',
};

const openingsPageSize = 25;

export function postedTime(postedAt: string): number | undefined {
  const time = Date.parse(postedAt);
  return Number.isFinite(time) ? time : undefined;
}

export function openingChoices(
  openings: ReadonlyArray<CompanyOpeningRow>,
  field: 'department' | 'workplace',
): Array<{ value: string; label: string }> {
  return [...new Set(openings.map((opening) => opening[field].trim()).filter(Boolean))]
    .toSorted((a, b) => a.localeCompare(b))
    .map((value) => ({ value, label: value }));
}

export function matchingOpenings(
  openings: ReadonlyArray<CompanyOpeningRow>,
  filters: OpeningFilters,
): Array<CompanyOpeningRow> {
  const words = filters.keyword.toLowerCase().split(/\s+/u).filter(Boolean);
  return openings
    .filter((opening) => {
      const text = [opening.title, opening.place, opening.department, opening.workplace]
        .join(' ')
        .toLowerCase();
      return (
        words.every((word) => text.includes(word)) &&
        (!filters.department || opening.department.trim() === filters.department) &&
        (!filters.workplace || opening.workplace.trim() === filters.workplace)
      );
    })
    .toSorted((a, b) => {
      const titleOrder = a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
      if (filters.order === 'title') {
        return titleOrder;
      }
      const left = postedTime(a.postedAt);
      const right = postedTime(b.postedAt);
      if (left === undefined) {
        return right === undefined ? titleOrder : 1;
      }
      if (right === undefined) {
        return -1;
      }
      return (filters.order === 'oldest' ? left - right : right - left) || titleOrder;
    });
}

export function openingsPage(openings: ReadonlyArray<CompanyOpeningRow>, requestedPage: number) {
  const pageCount = Math.max(1, Math.ceil(openings.length / openingsPageSize));
  const page = Math.max(0, Math.min(requestedPage, pageCount - 1));
  const start = page * openingsPageSize;
  return {
    page,
    pageCount,
    start: openings.length === 0 ? 0 : start + 1,
    end: Math.min(start + openingsPageSize, openings.length),
    rows: openings.slice(start, start + openingsPageSize),
  };
}
