import type { CompanyOpeningRow } from '@features/studio/components/company-openings-table';
import type { BoardOpening } from '@repo/jobs/contract/board-openings';
import { boardOf, isBoardKey, postingKeyOf } from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import type { Job } from '@repo/jobs/contract/jobs';

/** Match every stage in Jobs, including jobs added by URL before a board identity was known. */
export function savedOpeningRows(
  board: Board,
  openings: ReadonlyArray<BoardOpening>,
  jobs: ReadonlyArray<Pick<Job, 'id' | 'postingKey' | 'url'>>,
): Array<CompanyOpeningRow> {
  const saved = new Map<string, string>();
  const byUrl = new Map<string, string | null>();
  for (const opening of openings) {
    // Some employers use the same careers URL for several openings.
    byUrl.set(opening.url, byUrl.has(opening.url) ? null : postingKeyOf(board, opening.id));
  }
  for (const job of jobs) {
    if (isBoardKey(job.postingKey)) {
      saved.set(job.postingKey, job.id);
    } else if (job.url) {
      const linked = boardOf(job.url);
      const key = linked ? postingKeyOf(linked, linked.postingId) : byUrl.get(job.url);
      if (key && !saved.has(key)) {
        saved.set(key, job.id);
      }
    }
  }
  return openings.map((opening) => ({
    ...opening,
    studioJobId: saved.get(postingKeyOf(board, opening.id)),
  }));
}

export const openingOrders = [
  { value: 'newest', label: 'Newest listed' },
  { value: 'oldest', label: 'Oldest listed' },
  { value: 'title', label: 'Title A–Z' },
] as const;

export const listedPeriods = [
  { value: '', label: 'Any date' },
  { value: 'week', label: 'Last 7 days' },
  { value: 'month', label: 'Last 30 days' },
  { value: 'unknown', label: 'Date unknown' },
] as const;

type OpeningOrder = (typeof openingOrders)[number]['value'];
export type OpeningFilters = {
  readonly keyword: string;
  readonly department: string;
  readonly workplace: string;
  readonly order: OpeningOrder;
  readonly listed: (typeof listedPeriods)[number]['value'];
};

export const emptyOpeningFilters: OpeningFilters = {
  keyword: '',
  department: '',
  workplace: '',
  order: 'newest',
  listed: '',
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
  now: number,
): Array<CompanyOpeningRow> {
  const words = filters.keyword.toLowerCase().split(/\s+/u).filter(Boolean);
  return openings
    .filter((opening) => {
      const text = [opening.title, opening.place, opening.department, opening.workplace]
        .join(' ')
        .toLowerCase();
      const listed = postedTime(opening.postedAt);
      const when = filters.listed;
      const inPeriod =
        when === '' ||
        (when === 'unknown'
          ? listed === undefined
          : listed !== undefined &&
            listed <= now &&
            listed >= now - (when === 'week' ? 7 : 30) * 86_400_000);
      return (
        inPeriod &&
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
