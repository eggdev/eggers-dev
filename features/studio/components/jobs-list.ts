import type { Stage } from '@repo/jobs/contract/applications';
import type { Fit, Job } from '@repo/jobs/contract/jobs';
import { hasJobAlerts } from '@repo/jobs/contract/prompt-guard';

/**
 * The filters, the order and the search of the Jobs list, on this device.
 * "All" holds every job that is not Closed, so a closed job leaves the
 * working list and stays under its own filter. A search keeps a job when its
 * company, title and place hold each word, in any case and any order, as in
 * the bank.
 */

export type JobFilter = {
  readonly id: string;
  readonly label: string;
  readonly stage?: Stage;
  readonly flagged?: boolean;
};

export const jobFilters: ReadonlyArray<JobFilter> = [
  { id: 'all', label: 'All' },
  { id: 'found', label: 'Found', stage: 'Found' },
  { id: 'saved', label: 'Saved', stage: 'Saved' },
  { id: 'applied', label: 'Applied', stage: 'Applied' },
  { id: 'interviewing', label: 'Interviewing', stage: 'Interviewing' },
  { id: 'flagged', label: 'Flagged', flagged: true },
  { id: 'closed', label: 'Closed', stage: 'Closed' },
];

/** The filter of an address, or "All" for none or one this list does not know. */
export function filterOf(id: string | undefined): JobFilter {
  return jobFilters.find((filter) => filter.id === id) ?? { id: 'all', label: 'All' };
}

/** Whether a filter keeps a job. */
function keeps(filter: JobFilter, job: Job, fit?: Fit): boolean {
  if (filter.flagged) {
    return hasJobAlerts(job, fit);
  }
  return filter.stage ? job.stage === filter.stage : job.stage !== 'Closed';
}

/** How many jobs each filter keeps, by its ID. */
export function countsOf(
  jobs: ReadonlyArray<Job>,
  fits?: ReadonlyMap<string, Fit>,
): Record<string, number> {
  return Object.fromEntries(
    jobFilters.map((filter) => [
      filter.id,
      jobs.filter((job) => keeps(filter, job, fits?.get(job.id))).length,
    ]),
  );
}

/** The words of a search, lower case. */
export function searchWords(query: string): ReadonlyArray<string> {
  return query.toLowerCase().split(/\s+/u).filter(Boolean);
}

/** Precomputed lowercase search text per job ID so typing avoids re-lowercasing every row. */
export function buildSearchIndex(jobs: ReadonlyArray<Job>): ReadonlyMap<string, string> {
  return new Map(
    jobs.map((job) => [job.id, `${job.company} ${job.title} ${job.place}`.toLowerCase()]),
  );
}

/** The jobs that a filter and the words of a search keep, in the order given. */
export function shownJobs(
  jobs: ReadonlyArray<Job>,
  filter: JobFilter,
  words: ReadonlyArray<string>,
  fits?: ReadonlyMap<string, Fit>,
  searchIndex?: ReadonlyMap<string, string>,
): ReadonlyArray<Job> {
  return jobs.filter((job) => {
    if (!keeps(filter, job, fits?.get(job.id))) {
      return false;
    }
    if (words.length === 0) {
      return true;
    }
    const text =
      searchIndex?.get(job.id) ?? `${job.company} ${job.title} ${job.place}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/**
 * The orders of the list. Best fit is the default; the address names the
 * others. "Strong & fresh" puts the strong, fresh matches first, then the
 * rest by best fit.
 */
export const jobOrders = [
  { id: 'fit', label: 'Best fit' },
  { id: 'strong', label: 'Strong & fresh' },
  { id: 'newest', label: 'Newest' },
] as const;
export type JobOrder = (typeof jobOrders)[number]['id'];

/** The order of an address, or best fit for none or one this list does not know. */
export function orderOf(id: string | undefined): JobOrder {
  return jobOrders.find((order) => order.id === id)?.id ?? 'fit';
}

const hour = 60 * 60 * 1000;
const minute = 60_000;

/**
 * How long ago a time was, short at any age so it fits the end of a list
 * row: "just now", "35m ago", "5h ago", "12d ago", "3mo ago", "2y ago". A
 * time a little ahead of the clock reads as now.
 */
function agoOf(time: number, now: number): string {
  const age = Math.max(0, now - time);
  const days = Math.floor(age / (24 * hour));
  if (age < minute) {
    return 'just now';
  }
  if (age < hour) {
    return `${Math.floor(age / minute)}m ago`;
  }
  if (days < 1) {
    return `${Math.floor(age / hour)}h ago`;
  }
  if (days < 60) {
    return `${days}d ago`;
  }
  return days < 365 ? `${Math.floor(days / 30)}mo ago` : `${Math.floor(days / 365)}y ago`;
}

/** "Posted 5h ago", from the board's own time of a posting, or '' for a job with none. */
export function postedLabel(iso: string | null | undefined, now: number): string {
  const posted = Date.parse(iso ?? '');
  return Number.isNaN(posted) ? '' : `Posted ${agoOf(posted, now)}`;
}

/**
 * The age of a job, said honestly: "Posted 5h ago" when its board gives the
 * time, else "Seen 5h ago" from when the studio found it, and "Added 5h ago"
 * for a job the owner typed.
 */
export function ageLabel(job: Job, now: number): string {
  const posted = postedLabel(job.postedAt, now);
  if (posted) {
    return posted;
  }
  const found = Date.parse(job.foundAt);
  if (Number.isNaN(found)) {
    return '';
  }
  return `${job.source === 'typed' ? 'Added' : 'Seen'} ${agoOf(found, now)}`;
}

/** Whether a job's deadline to apply is still ahead. */
export function closesAhead(job: Job, now: number): boolean {
  const closes = Date.parse(job.closesAt ?? '');
  return !Number.isNaN(closes) && closes > now;
}

/** How long a posting counts as fresh: the first 72 hours, while an application is among the first. */
const freshFor = 72 * hour;

/** Whether a posting went up within the last 72 hours, by its board's own time. */
export function isFresh(job: Job, now: number): boolean {
  const posted = Date.parse(job.postedAt ?? '');
  return !Number.isNaN(posted) && now - posted < freshFor;
}

/** The time of a job for the newest order: when its posting went up, else when it was found. */
function newestTime(job: Job): string {
  return job.postedAt || job.foundAt;
}

/** The newest first, then by ID. */
function newest(a: Job, b: Job): number {
  return newestTime(b).localeCompare(newestTime(a)) || a.id.localeCompare(b.id);
}

/**
 * Where an unrated job that is less than 72 hours old sits in the best-fit
 * order: as if it scored 6.5 of 10. It comes after the jobs rated 7 and up,
 * which the model says to apply for, and before the rest, so a fresh job is
 * seen while it is fresh even when no rating ran for it.
 */
export const freshUnratedRank = 6.5;

/** Whether a fit rating has a result to show: rated, or rating again with its last result. */
export function shownFit(fit: Fit | undefined): fit is Fit {
  return fit !== undefined && fit.state !== 'failed' && fit.score > 0;
}

/** Whether a hard stop ruled a job out. */
export function stopped(fit: Fit | undefined): boolean {
  return shownFit(fit) && (fit.stops ?? []).length > 0;
}

/** The lowest score of a strong match, which also counts any rating that says Apply. */
const strongScore = 8;

/**
 * Whether a job is a strong, fresh match: its rating says Apply or scores 8
 * or more, no hard stop rules it out, its posting went up in the last 72
 * hours by its board's own time, and the owner has not applied yet. These
 * are the jobs to apply for first, while an application is among the first.
 */
export function isStrongFresh(job: Job, fit: Fit | undefined, now: number): boolean {
  return (
    shownFit(fit) &&
    !stopped(fit) &&
    (fit.score >= strongScore || fit.recommendation === 'Apply') &&
    isFresh(job, now) &&
    (job.stage === 'Found' || job.stage === 'Saved')
  );
}

/**
 * The rank of a job in the best-fit order: its score when it has a rating
 * to show, the fresh rank when it has none and went up (or was found) in
 * the last 72 hours, and 0 otherwise. A job a hard stop ruled out sinks
 * below every other.
 */
export function fitRank(job: Job, fit: Fit | undefined, now: number): number {
  if (stopped(fit)) {
    return -1;
  }
  if (shownFit(fit)) {
    return fit.score;
  }
  const since = Date.parse(newestTime(job));
  return !Number.isNaN(since) && now - since < freshFor ? freshUnratedRank : 0;
}

/**
 * The jobs in an order. Best fit puts the highest rank first; strong & fresh
 * puts the strong, fresh matches first, then the same; newest puts the
 * latest posting first. Each one breaks a tie by the newest, then by ID.
 */
export function orderedJobs(
  jobs: ReadonlyArray<Job>,
  fits: ReadonlyMap<string, Fit>,
  order: JobOrder,
  now: number,
): ReadonlyArray<Job> {
  if (order === 'newest') {
    return jobs.toSorted(newest);
  }
  const ranks = new Map(
    jobs.map((job) => {
      const fit = fits.get(job.id);
      const first = order === 'strong' && isStrongFresh(job, fit, now) ? 100 : 0;
      return [job.id, first + fitRank(job, fit, now)];
    }),
  );
  return jobs.toSorted((a, b) => (ranks.get(b.id) ?? 0) - (ranks.get(a.id) ?? 0) || newest(a, b));
}
