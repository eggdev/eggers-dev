import { contactRecord } from '@repo/jobs/contract/applications';
import type { Contact } from '@repo/jobs/contract/applications';
import { companyApplyGuideRecord } from '@repo/jobs/contract/apply-guide';
import type { CompanyApplyGuide } from '@repo/jobs/contract/apply-guide';
import { pullId, pullRecord } from '@repo/jobs/contract/board-openings';
import type { Pull } from '@repo/jobs/contract/board-openings';
import { companyKeyOf } from '@repo/jobs/contract/company-rules';
import { fitStatusId, fitStatusRecord } from '@repo/jobs/contract/fit-jobs';
import { interviewPrepRecord } from '@repo/jobs/contract/interview-prep';
import type { InterviewPrep } from '@repo/jobs/contract/interview-prep';
import {
  fitRecord,
  jobRecord,
  preferencesId,
  preferencesRecord,
  watchedCompanyRecord,
} from '@repo/jobs/contract/jobs';
import type { Fit, Job, WatchedCompany } from '@repo/jobs/contract/jobs';
import { preferenceListsOf } from '@repo/jobs/contract/preferences';
import type { PreferenceLists } from '@repo/jobs/contract/preferences';
import { resumeRecord } from '@repo/jobs/contract/resume';
import type { Resume } from '@repo/jobs/contract/resume';
import { blankSource, sourceIds, sourceRecord } from '@repo/jobs/contract/sources';
import type { Source, SourceId } from '@repo/jobs/contract/sources';
import { triageDigestId, triageDigestRecord } from '@repo/jobs/contract/triage-digest';
import type { TriageDigest } from '@repo/jobs/contract/triage-digest';
import { useRecord, useRecords } from '@repo/sync/ui/sync-provider';
import { useMemo } from 'react';

/**
 * Jobs from the object pool. They load with the organization group, so a
 * screen needs no gate for them. The jobs of one owner are few, so the
 * order derives each time one changes.
 */

/** The newest found first. The Jobs list orders them its own way, with their fits. */
function newestFirst(a: Job, b: Job): number {
  return b.foundAt.localeCompare(a.foundAt) || a.id.localeCompare(b.id);
}

/** Every job, newest found first. */
export function useJobs(): ReadonlyArray<Job> {
  const rows = useRecords(jobRecord);
  return useMemo(() => rows.toSorted(newestFirst), [rows]);
}

/** The number of jobs at Found, as the sidebar shows it. */
export function useFoundCount(): number {
  const rows = useRecords(jobRecord);
  return useMemo(() => rows.filter((job) => job.stage === 'Found').length, [rows]);
}

/** The watched companies, in the order the owner added them. */
export function useCompanies(): ReadonlyArray<WatchedCompany> {
  const rows = useRecords(watchedCompanyRecord);
  return useMemo(
    () =>
      rows.toSorted((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)),
    [rows],
  );
}

/** The preferences and the hard stops, each empty or off before the owner first sets it. */
export function usePreferences(): PreferenceLists {
  return preferenceListsOf(useRecord(preferencesRecord, preferencesId));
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
  const rows = useRecords(fitRecord);
  return useMemo(() => new Map(rows.map((fit) => [fit.id, fit])), [rows]);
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

/** Private grounded interview prep for one job, or undefined before first requested. */
export function useInterviewPrep(jobId: string): InterviewPrep | undefined {
  return useRecord(interviewPrepRecord, jobId);
}

/** Rolling 24-hour rapid-triage digest, or undefined before the first triage batch runs. */
export function useTriageDigest(): TriageDigest | undefined {
  return useRecord(triageDigestRecord, triageDigestId);
}

/** The contacts of one job, in the order the owner added them. */
export function useContacts(jobId: string): ReadonlyArray<Contact> {
  const rows = useRecords(contactRecord);
  return useMemo(
    () =>
      rows
        .filter((contact) => contact.jobId === jobId)
        .toSorted((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)),
    [rows, jobId],
  );
}

/** Per-company careers-page apply guide, or undefined before that company has been checked. */
export function useCompanyApplyGuide(company: string): CompanyApplyGuide | undefined {
  const key = companyKeyOf(company);
  return useRecord(companyApplyGuideRecord, key || '_none');
}

/** Each source past the watched companies, in its order, as on and unread before its first read. */
export function useSources(): ReadonlyArray<Source & { readonly id: SourceId }> {
  const rows = useRecords(sourceRecord);
  return useMemo(() => {
    const stored = new Map(rows.map((source) => [source.id, source]));
    return sourceIds.map((id) => ({ ...(stored.get(id) ?? blankSource(id)), id }));
  }, [rows]);
}
