import type { CompanyOpeningRow } from '@features/studio/components/company-openings-table';
import type { BoardOpening } from '@repo/jobs/contract/board-openings';
import { boardOf, postingKeyOf } from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import { isBoardKey, nameKeyOf } from '@repo/jobs/contract/dedupe';
import type { Job } from '@repo/jobs/contract/jobs';

/** Projects active listed Studio jobs into opening rows for org drawers and detail pages. */
export function trackedOpeningRows(
  jobs: ReadonlyArray<Job>,
  now: number,
): Array<CompanyOpeningRow> {
  return jobs
    .filter((job) => job.listed && (!job.closesAt || Date.parse(job.closesAt) > now))
    .map((job) => ({
      id: job.id,
      studioJobId: job.id,
      title: job.title,
      place: job.place,
      url: job.url,
      department: job.department ?? '',
      workplace: job.workplace ?? '',
      postedAt: job.postedAt ?? '',
      pay: job.pay ?? '',
    }));
}

/** A null entry means that this clue alone cannot identify a record. */
function indexUnique(index: Map<string, string | null>, clue: string, id: string | null) {
  if (clue) {
    index.set(clue, index.has(clue) ? null : id);
  }
}

/** Match every stage in Jobs across arbitrary multi-company openings, linking back to Studio jobs. */
export function matchedOpeningRows<
  T extends {
    readonly id: string;
    readonly title: string;
    readonly url: string;
    readonly companyName: string;
    readonly board: Board;
    readonly uniqueName?: boolean | null;
    readonly uniqueUrl?: boolean | null;
  },
>(
  entries: ReadonlyArray<T>,
  jobs: ReadonlyArray<Pick<Job, 'id' | 'postingKey' | 'url' | 'company' | 'title'>>,
): Array<T & { readonly studioJobId?: string; readonly matchByName?: boolean }> {
  const saved = new Map<string, string>();
  const byUrl = new Map<string, string | null>();
  const byName = new Map<string, string | null>();
  const jobsByName = new Map<string, string | null>();
  const candidates = entries.map((entry) => ({
    entry,
    key: postingKeyOf(entry.board, entry.id),
    name: nameKeyOf(entry.companyName, entry.title),
  }));
  for (const { entry, key, name } of candidates) {
    indexUnique(byUrl, entry.url, entry.uniqueUrl === false ? null : key);
    indexUnique(byName, name, entry.uniqueName === false ? null : key);
  }
  for (const job of jobs) {
    if (isBoardKey(job.postingKey)) {
      saved.set(job.postingKey, job.id);
    } else {
      const linked = boardOf(job.url);
      const key = linked?.postingId ? postingKeyOf(linked, linked.postingId) : byUrl.get(job.url);
      // A job already linked to one posting cannot claim another one by title.
      indexUnique(jobsByName, nameKeyOf(job.company, job.title), key ? null : job.id);
      if (key && !saved.has(key)) {
        saved.set(key, job.id);
      }
    }
  }
  return candidates.map(({ entry, key, name }) => {
    const legacyJob = jobsByName.get(name);
    const matchByName = byName.get(name) === key && legacyJob !== null;
    const studioJobId = saved.get(key) ?? (matchByName ? legacyJob : undefined);
    return { ...entry, studioJobId: studioJobId ?? undefined, matchByName };
  });
}

/** Match every stage in Jobs for openings belonging to one company board. */
export function savedOpeningRows(
  company: string,
  board: Board,
  openings: ReadonlyArray<BoardOpening>,
  jobs: ReadonlyArray<Pick<Job, 'id' | 'postingKey' | 'url' | 'company' | 'title'>>,
): Array<CompanyOpeningRow> {
  return matchedOpeningRows(
    openings.map((opening) => ({ ...opening, companyName: company, board })),
    jobs,
  ).map(({ companyName: _companyName, board: _board, ...rest }) => rest);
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
