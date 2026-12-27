import * as ApplyGuide from '@repo/jobs/contract/apply-guide';
import * as CompanyRules from '@repo/jobs/contract/company-rules';
import * as FitChecks from '@repo/jobs/contract/fit-checks';
import * as Resume from '@repo/jobs/contract/resume';
import * as Sources from '@repo/jobs/contract/sources';
import type { Source } from '@repo/jobs/contract/sources';
import * as ApplyGuides from '@repo/jobs/repo/apply-guides';
import * as Contacts from '@repo/jobs/repo/contacts';
import * as Fits from '@repo/jobs/repo/fits';
import * as InterviewPrep from '@repo/jobs/repo/interview-prep';
import * as Jobs from '@repo/jobs/repo/jobs';
import * as Linkedin from '@repo/jobs/repo/linkedin';
import * as Resumes from '@repo/jobs/repo/resumes';
import * as SourcesModule from '@repo/jobs/repo/sources';
import type { SqlDatabase } from '@repo/sync/service/database';
import { Effect } from 'effect';

/**
 * Full owner read helpers for server callers outside `@repo/jobs` (such as
 * the studio MCP endpoint). Keeps table shapes and `repo/` private to the
 * package.
 */

export function readStudioPreferences(db: SqlDatabase, organizationId: string) {
  return Jobs.findPreferences(db, organizationId).pipe(
    Effect.map((row) => (row ? Jobs.preferencesToRecord(row) : null)),
  );
}

export function readStudioLinkedIn(db: SqlDatabase, organizationId: string) {
  return Linkedin.findLinkedIn(db, organizationId).pipe(
    Effect.map((row) => (row ? Linkedin.copyToRecord(row) : null)),
  );
}

export function readStudioCompanies(db: SqlDatabase, organizationId: string) {
  return Effect.all({
    rows: Jobs.companiesOf(db, organizationId),
    guides: ApplyGuides.readApplyGuides(db, organizationId),
  }).pipe(
    Effect.map(({ rows, guides }) => {
      const byKey = new Map(
        guides.map((guide) => [guide.id, ApplyGuides.applyGuideToRecord(guide)]),
      );
      return rows.map((row) => {
        const company = Jobs.companyToRecord(row);
        const applyGuide = byKey.get(CompanyRules.companyKeyOf(company.name)) ?? null;
        return { ...company, applyGuide };
      });
    }),
  );
}

function readStudioSources(db: SqlDatabase, organizationId: string) {
  return SourcesModule.readSources(db, organizationId).pipe(
    Effect.map((rows): Source[] => {
      const byId = new Map(rows.map((row) => [row.id, row]));
      return Sources.sourceIds.map((id) => byId.get(id) ?? Sources.blankSource(id));
    }),
  );
}

export function readStudioResume(db: SqlDatabase, organizationId: string, id: string) {
  return Resumes.findResume(db, organizationId, id).pipe(
    Effect.map((row) => (row ? Resumes.resumeToRecord(row) : null)),
  );
}

export type StudioJobsFilter = {
  readonly stage?: string;
  readonly company?: string;
  readonly recommendation?: string;
  readonly limit?: number;
};

export function readStudioJobs(
  db: SqlDatabase,
  organizationId: string,
  filter: StudioJobsFilter = {},
) {
  return Effect.all({
    data: Jobs.readJobs(db, organizationId),
    fits: Fits.readFits(db, organizationId),
    contacts: Contacts.readContacts(db, organizationId),
    resumes: Resumes.readResumes(db, organizationId),
    preps: InterviewPrep.readInterviewPreps(db, organizationId),
    sources: readStudioSources(db, organizationId),
    guides: ApplyGuides.readApplyGuides(db, organizationId),
  }).pipe(
    Effect.map(({ data, fits, contacts, resumes, preps, sources, guides }) => {
      const fitById = new Map(fits.map((fit) => [fit.id, fit]));
      const resumeById = new Map(resumes.map((resume) => [resume.id, resume]));
      const prepById = new Map(preps.map((prep) => [prep.id, prep]));
      const guideByKey = new Map(
        guides.map((guide) => [guide.id, ApplyGuides.applyGuideToRecord(guide)]),
      );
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
        const applyGuide = ApplyGuide.effectiveApplyGuide(
          job.company,
          job.posting,
          job.url,
          guideByKey.get(CompanyRules.companyKeyOf(job.company)),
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
                confidence: fit.confidence ?? 0,
                checked: FitChecks.checkedSummaryOf(fit),
              }
            : null,
          resumeState: resume?.state ?? null,
          interviewPrepState: prep?.state ?? null,
          applyChannel: applyGuide.channel,
          applyEmail: applyGuide.email,
        };
      });
      const general = resumeById.get(Resume.generalResumeId);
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

export function readStudioJob(db: SqlDatabase, organizationId: string, jobId: string) {
  return Effect.all({
    job: Jobs.findJob(db, organizationId, jobId),
    fit: Fits.findFit(db, organizationId, jobId),
    contacts: Contacts.contactsForJobs(db, organizationId, [jobId]),
    resume: Resumes.findResume(db, organizationId, jobId),
    prep: InterviewPrep.findInterviewPrep(db, organizationId, jobId),
  }).pipe(
    Effect.flatMap(({ job, fit, contacts, resume, prep }) => {
      if (!job) {
        return Effect.succeed(null);
      }
      return Effect.all({
        guideRow: ApplyGuides.findApplyGuide(db, organizationId, job.company),
        companyContacts: Contacts.contactsForJobCompany(db, organizationId, job),
      }).pipe(
        Effect.map(({ guideRow, companyContacts }) => {
          const companyApplyGuide = guideRow ? ApplyGuides.applyGuideToRecord(guideRow) : null;
          const applyGuide = ApplyGuide.effectiveApplyGuide(
            job.company,
            job.posting,
            job.url,
            companyApplyGuide,
          );
          const mailtoHref = ApplyGuide.buildMailtoHref(applyGuide, job.title);
          return {
            job: Jobs.jobToRecord(job),
            fit: fit ? Fits.fitToRecord(fit) : null,
            contacts,
            companyContacts,
            resume: resume ? Resumes.resumeToRecord(resume) : null,
            interviewPrep: prep ? InterviewPrep.interviewPrepToRecord(prep) : null,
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
