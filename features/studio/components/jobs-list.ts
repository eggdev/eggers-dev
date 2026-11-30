import type { Job, Stage } from '@repo/jobs/contract/jobs';

/**
 * The filters and the search of the Jobs list, on this device. "All" holds
 * every job that is not Closed, so a closed job leaves the working list and
 * stays under its own filter. A search keeps a job when its company, title
 * and place hold each word, in any case and any order, as in the bank.
 */

export type JobFilter = { readonly id: string; readonly label: string; readonly stage?: Stage };

export const jobFilters: ReadonlyArray<JobFilter> = [
  { id: 'all', label: 'All' },
  { id: 'found', label: 'Found', stage: 'Found' },
  { id: 'saved', label: 'Saved', stage: 'Saved' },
  { id: 'applied', label: 'Applied', stage: 'Applied' },
  { id: 'interviewing', label: 'Interviewing', stage: 'Interviewing' },
  { id: 'closed', label: 'Closed', stage: 'Closed' },
];

/** The filter of an address, or "All" for none or one this list does not know. */
export function filterOf(id: string | undefined): JobFilter {
  return jobFilters.find((filter) => filter.id === id) ?? { id: 'all', label: 'All' };
}

/** Whether a filter keeps a job. */
function keeps(filter: JobFilter, job: Job): boolean {
  return filter.stage ? job.stage === filter.stage : job.stage !== 'Closed';
}

/** How many jobs each filter keeps, by its ID. */
export function countsOf(jobs: ReadonlyArray<Job>): Record<string, number> {
  return Object.fromEntries(
    jobFilters.map((filter) => [filter.id, jobs.filter((job) => keeps(filter, job)).length]),
  );
}

/** The words of a search, lower case. */
export function searchWords(query: string): ReadonlyArray<string> {
  return query.toLowerCase().split(/\s+/u).filter(Boolean);
}

/** The jobs that a filter and the words of a search keep, in the order given. */
export function shownJobs(
  jobs: ReadonlyArray<Job>,
  filter: JobFilter,
  words: ReadonlyArray<string>,
): ReadonlyArray<Job> {
  return jobs.filter((job) => {
    if (!keeps(filter, job)) {
      return false;
    }
    const text = `${job.company} ${job.title} ${job.place}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
