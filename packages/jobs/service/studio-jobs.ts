import { buildMailtoHref, effectiveApplyGuide } from '@repo/jobs/contract/apply-guide';
import { companyKeyOf } from '@repo/jobs/contract/company-rules';
import { generalResumeId } from '@repo/jobs/contract/resume';
import { blankSource, sourceIds } from '@repo/jobs/contract/sources';
import type { Source } from '@repo/jobs/contract/sources';
import { applyGuideToRecord, findApplyGuide, readApplyGuides } from '@repo/jobs/repo/apply-guides';
import { readContacts } from '@repo/jobs/repo/contacts';
import { findFit, fitToRecord, readFits } from '@repo/jobs/repo/fits';
import {
  findInterviewPrep,
  interviewPrepToRecord,
  readInterviewPreps,
} from '@repo/jobs/repo/interview-prep';
import {
  companiesOf,
  companyToRecord,
  findJob,
  findPreferences,
  jobToRecord,
  preferencesToRecord,
  readJobs,
} from '@repo/jobs/repo/jobs';
import { copyToRecord, findLinkedIn } from '@repo/jobs/repo/linkedin';
import { findResume, readResumes, resumeToRecord } from '@repo/jobs/repo/resumes';
import { readSources } from '@repo/jobs/repo/sources';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { Effect } from 'effect';

/**
 * Full owner read helpers for server callers outside `@repo/jobs` (such as
 * the studio MCP endpoint). Keeps table shapes and `repo/` private to the
 * package.
 */

export function readStudioPreferences(db: DrizzleDatabase, organizationId: string) {
  return findPreferences(db, organizationId).pipe(
    Effect.map((row) => (row ? preferencesToRecord(row) : null)),
  );
}

export function readStudioLinkedIn(db: DrizzleDatabase, organizationId: string) {
  return findLinkedIn(db, organizationId).pipe(
    Effect.map((row) => (row ? copyToRecord(row) : null)),
  );
}

export function readStudioCompanies(db: DrizzleDatabase, organizationId: string) {
  return Effect.all({
    rows: companiesOf(db, organizationId),
    guides: readApplyGuides(db, organizationId),
  }).pipe(
    Effect.map(({ rows, guides }) => {
      const byKey = new Map(guides.map((guide) => [guide.id, applyGuideToRecord(guide)]));
      return rows.map((row) => {
        const company = companyToRecord(row);
        const applyGuide = byKey.get(companyKeyOf(company.name)) ?? null;
        return { ...company, applyGuide };
      });
    }),
  );
}

function readStudioSources(db: DrizzleDatabase, organizationId: string) {
  return readSources(db, organizationId).pipe(
    Effect.map((rows): Array<Source> => {
      const byId = new Map(rows.map((row) => [row.id, row]));
      return sourceIds.map((id) => byId.get(id) ?? blankSource(id));
    }),
  );
}

export function readStudioResume(db: DrizzleDatabase, organizationId: string, id: string) {
  return findResume(db, organizationId, id).pipe(
    Effect.map((row) => (row ? resumeToRecord(row) : null)),
  );
}

export type StudioJobsFilter = {
  readonly stage?: string;
  readonly company?: string;
  readonly recommendation?: string;
  readonly limit?: number;
};

export function readStudioJobs(
  db: DrizzleDatabase,
  organizationId: string,
  filter: StudioJobsFilter = {},
) {
  return Effect.all({
    data: readJobs(db, organizationId),
    fits: readFits(db, organizationId),
    contacts: readContacts(db, organizationId),
    resumes: readResumes(db, organizationId),
    preps: readInterviewPreps(db, organizationId),
    sources: readStudioSources(db, organizationId),
    guides: readApplyGuides(db, organizationId),
  }).pipe(
    Effect.map(({ data, fits, contacts, resumes, preps, sources, guides }) => {
      const fitById = new Map(fits.map((fit) => [fit.id, fit]));
      const resumeById = new Map(resumes.map((resume) => [resume.id, resume]));
      const prepById = new Map(preps.map((prep) => [prep.id, prep]));
      const guideByKey = new Map(guides.map((guide) => [guide.id, applyGuideToRecord(guide)]));
      const contactsByJob = new Map<string, number>();
      for (const contact of contacts) {
        contactsByJob.set(contact.jobId, (contactsByJob.get(contact.jobId) ?? 0) + 1);
      }

      const companyNeedle = filter.company?.trim().toLowerCase() ?? '';
      const filtered = data.jobs.filter((job) => {
        if (filter.stage && job.stage !== filter.stage) {
          return false;
        }
        if (companyNeedle && !job.company.toLowerCase().includes(companyNeedle)) {
          return false;
        }
        if (filter.recommendation) {
          const fit = fitById.get(job.id);
          if (fit?.recommendation !== filter.recommendation) {
            return false;
          }
        }
        return true;
      });
      const limit = Math.min(200, Math.max(1, Math.trunc(filter.limit ?? 50)));
      const jobs = filtered.slice(0, limit).map((job) => {
        const fit = fitById.get(job.id);
        const resume = resumeById.get(job.id);
        const prep = prepById.get(job.id);
        const applyGuide = effectiveApplyGuide(
          job.company,
          job.posting,
          job.url,
          guideByKey.get(companyKeyOf(job.company)),
        );
        return {
          id: job.id,
          company: job.company,
          title: job.title,
          place: job.place,
          url: job.url,
          source: job.source,
          foundBy: job.foundBy ?? '',
          stage: job.stage,
          listed: job.listed,
          readState: job.readState,
          readProblem: job.readProblem,
          pay: job.pay ?? '',
          workplace: job.workplace ?? '',
          appliedAt: job.appliedAt ?? '',
          appliedVia: job.appliedVia ?? '',
          followUpAt: job.followUpAt ?? '',
          foundAt: job.foundAt,
          updatedAt: job.updatedAt,
          promptAlertCount: (job.promptAlerts ?? []).length,
          contactCount: contactsByJob.get(job.id) ?? 0,
          fit: fit
            ? {
                state: fit.state,
                score: fit.score,
                grade: fit.grade ?? '',
                recommendation: fit.recommendation,
                depth: fit.depth ?? 'deep',
              }
            : null,
          resumeState: resume?.state ?? null,
          interviewPrepState: prep?.state ?? null,
          applyChannel: applyGuide.channel,
          applyEmail: applyGuide.email,
        };
      });
      const general = resumeById.get(generalResumeId);
      return {
        total: filtered.length,
        returned: jobs.length,
        jobs,
        pull: data.pull ?? null,
        sources,
        generalResume: general
          ? {
              id: general.id,
              state: general.state,
              lineCount: general.lines.length,
              snapshotCount: general.snapshots.length,
              updatedAt: general.updatedAt,
            }
          : null,
      };
    }),
  );
}

export function readStudioJob(db: DrizzleDatabase, organizationId: string, jobId: string) {
  return Effect.all({
    job: findJob(db, organizationId, jobId),
    fit: findFit(db, organizationId, jobId),
    contacts: readContacts(db, organizationId),
    resume: findResume(db, organizationId, jobId),
    prep: findInterviewPrep(db, organizationId, jobId),
  }).pipe(
    Effect.flatMap(({ job, fit, contacts, resume, prep }) => {
      if (!job) {
        return Effect.succeed(null);
      }
      return findApplyGuide(db, organizationId, job.company).pipe(
        Effect.map((guideRow) => {
          const companyApplyGuide = guideRow ? applyGuideToRecord(guideRow) : null;
          const applyGuide = effectiveApplyGuide(
            job.company,
            job.posting,
            job.url,
            companyApplyGuide,
          );
          const mailtoHref = buildMailtoHref(applyGuide, job.title);
          return {
            job: jobToRecord(job),
            fit: fit ? fitToRecord(fit) : null,
            contacts: contacts.filter((contact) => contact.jobId === jobId),
            resume: resume ? resumeToRecord(resume) : null,
            interviewPrep: prep ? interviewPrepToRecord(prep) : null,
            applyGuide: {
              ...applyGuide,
              ...(mailtoHref ? { mailtoHref } : {}),
            },
            companyApplyGuide,
          };
        }),
      );
    }),
  );
}
