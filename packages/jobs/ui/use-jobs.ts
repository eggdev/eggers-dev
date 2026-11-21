import {
  jobRecord,
  preferencesId,
  preferencesRecord,
  pullId,
  pullRecord,
  watchedCompanyRecord,
} from '@repo/jobs/contract/jobs';
import type { Job, Preferences, Pull, WatchedCompany } from '@repo/jobs/contract/jobs';
import { noPreferences } from '@repo/jobs/contract/preferences';
import { useRecord, useRecords } from '@repo/sync/ui/sync-provider';

/**
 * Jobs from the object pool. They load with the organization group, so a
 * screen needs no gate for them. The jobs of one owner are few, so the
 * order derives each time one changes.
 */

/**
 * The order of the list: the best fit first where a job has a fit rating,
 * then the newest found. No job has a rating until the fit feature rates
 * jobs, so the order is the newest found first.
 */
function newestFirst(a: Job, b: Job): number {
  return b.foundAt.localeCompare(a.foundAt) || a.id.localeCompare(b.id);
}

/** Every job, newest found first. */
export function useJobs(): ReadonlyArray<Job> {
  return useRecords(jobRecord).toSorted(newestFirst);
}

/** The number of jobs at Found, as the sidebar shows it. */
export function useFoundCount(): number {
  return useRecords(jobRecord).filter((job) => job.stage === 'Found').length;
}

/** The watched companies, in the order the owner added them. */
export function useCompanies(): ReadonlyArray<WatchedCompany> {
  return useRecords(watchedCompanyRecord).toSorted(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
}

/** The preferences, or empty lists before the owner first sets one. */
export function usePreferences(): Omit<Preferences, 'id' | 'updatedAt'> {
  return useRecord(preferencesRecord, preferencesId) ?? noPreferences;
}

/** The state of the pull of job boards, or undefined before the first pull. */
export function usePull(): Pull | undefined {
  return useRecord(pullRecord, pullId);
}
