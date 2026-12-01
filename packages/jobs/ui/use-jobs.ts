import {
  fitRecord,
  fitStatusId,
  fitStatusRecord,
  jobRecord,
  preferencesId,
  preferencesRecord,
  pullId,
  pullRecord,
  watchedCompanyRecord,
} from '@repo/jobs/contract/jobs';
import type { Fit, Job, Preferences, Pull, WatchedCompany } from '@repo/jobs/contract/jobs';
import { noPreferences } from '@repo/jobs/contract/preferences';
import { resumeRecord } from '@repo/jobs/contract/resume';
import type { Resume } from '@repo/jobs/contract/resume';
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

/** The fit rating of a job, or undefined while it has none. */
export function useFit(jobId: string): Fit | undefined {
  return useRecord(fitRecord, jobId);
}

/** The fit rating of each job, by the ID of the job, as the list rows read them. */
export function useFits(): ReadonlyMap<string, Fit> {
  return new Map(useRecords(fitRecord).map((fit) => [fit.id, fit]));
}

/**
 * Whether the studio's model is connected: true, false, or undefined before
 * the server first checked it. A screen offers a rating unless it is false.
 */
export function useModelConnected(): boolean | undefined {
  return useRecord(fitStatusRecord, fitStatusId)?.connected;
}

/** The resume of one job, or undefined before the first is asked for. */
export function useResume(jobId: string): Resume | undefined {
  return useRecord(resumeRecord, jobId);
}
