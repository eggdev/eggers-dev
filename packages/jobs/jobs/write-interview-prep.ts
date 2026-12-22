import * as Tree from '@repo/bank/contract/tree';
import { bankRecordsOf } from '@repo/bank/service/bank-records';
import * as InterviewPrep from '@repo/jobs/contract/interview-prep';
import * as InterviewPrepGrounding from '@repo/jobs/contract/interview-prep-grounding';
import type { FitProblem } from '@repo/jobs/contract/problems';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import * as PromptRules from '@repo/jobs/contract/prompt-rules';
import * as PromptScrub from '@repo/jobs/contract/prompt-scrub';
import * as JobAlerts from '@repo/jobs/jobs/job-alerts';
import type { ListingSnapshot } from '@repo/jobs/jobs/job-alerts';
import { companyHiringContextOf } from '@repo/jobs/repo/company-context';
import * as Contacts from '@repo/jobs/repo/contacts';
import * as Fits from '@repo/jobs/repo/fits';
import * as InterviewPrepModule from '@repo/jobs/repo/interview-prep';
import * as Jobs from '@repo/jobs/repo/jobs';
import type { FitRow } from '@repo/jobs/repo/rows-fits';
import type { JobRow } from '@repo/jobs/repo/rows-jobs';
import type { BankRecords } from '@repo/jobs/service/fit';
import * as InterviewPrep3 from '@repo/jobs/service/interview-prep';
import type { CheckedInterviewPrep } from '@repo/jobs/service/interview-prep';
import * as PromptGuardModule from '@repo/jobs/service/prompt-guard';
import type { ResumeGuardSnapshot } from '@repo/jobs/service/prompt-guard';
import * as Publication from '@repo/jobs/service/publication.server';
import * as ModelModule from '@repo/model/service/model';
import type { Profile } from '@repo/profile/contract/profile';
import { profileRecordOf } from '@repo/profile/service/profile-records';
import * as DatabaseModule from '@repo/sync/service/database';
import type { SqlDatabase } from '@repo/sync/service/database';
import * as JobsModule from '@repo/sync/service/jobs';
import { Clock, Effect, Result } from 'effect';

const prepRunId = (organizationId: string, jobId: string, startedAt: Date) =>
  `prep:${organizationId}:${jobId}:${startedAt.getTime()}`;
function bankPrepVersionOf(
  bank: BankRecords,
  profile: Pick<Profile, 'headline' | 'pitch' | 'howIWork'> | null | undefined,
  fit: FitRow | null | undefined,
): string {
  return `${Tree.bankVersionOf(bank.roles, bank.projects, bank.facts, bank.technologies)}|${JSON.stringify(
    [
      profile?.headline ?? '',
      profile?.pitch ?? '',
      profile?.howIWork ?? '',
      bank.education ?? [],
      bank.certifications ?? [],
      fit?.state ?? '',
      fit?.requestedAt?.getTime() ?? null,
      fit?.ratedAt?.getTime() ?? null,
    ],
  )}`;
}

const prepTokens = 24_000;

type DraftPrepOutcome =
  | { readonly problem: FitProblem; readonly prep?: undefined }
  | { readonly problem: ''; readonly prep: CheckedInterviewPrep };

function draftInterviewPrepOutcome(params: {
  readonly organizationId: string;
  readonly job: JobRow;
  readonly fit: FitRow | null;
  readonly bank: BankRecords;
  readonly profile: Pick<Profile, 'headline' | 'pitch' | 'howIWork'> | null | undefined;
  readonly allowFlagged: boolean;
}) {
  return Effect.gen(function* () {
    const model = yield* ModelModule.Model;
    const alerts = PromptGuard.unboundedJobFitAlerts(params.job, params.fit);
    if (alerts.length > 0 && !params.allowFlagged) {
      return { problem: 'refused' as const } satisfies DraftPrepOutcome;
    }
    if (!model.connected) {
      return { problem: 'not-connected' as const } satisfies DraftPrepOutcome;
    }
    if (
      !params.bank.facts.some((fact) => fact.text.trim() !== '') &&
      !params.bank.projects.some((project) => project.learning.trim() !== '')
    ) {
      return { problem: 'empty-bank' as const } satisfies DraftPrepOutcome;
    }
    const db = yield* DatabaseModule.Database;
    const now = yield* Clock.currentTimeMillis;
    const alertTerms = PromptGuard.allAvoidTermsOf(alerts);
    const projectTerms =
      alerts.length > 0
        ? params.bank.projects
            .map((project) => project.name.trim())
            .filter(
              (name) =>
                name.length >= 3 &&
                alerts.some((alert) => PromptGuardModule.matchesAlertProject(alert, name)),
            )
        : [];
    const seenTerms = new Set(alertTerms.map((term) => term.toLowerCase()));
    const avoidTerms = [
      ...alertTerms,
      ...projectTerms.filter((name) => {
        const key = name.toLowerCase();
        if (seenTerms.has(key)) {
          return false;
        }
        seenTerms.add(key);
        return true;
      }),
    ];
    const cleanJob: JobRow =
      alerts.length > 0
        ? { ...params.job, ...PromptGuard.scrubListingWithAlerts(params.job, alerts) }
        : params.job;
    const cleanFit =
      params.fit && alerts.length > 0
        ? PromptGuardModule.sanitizeFitForResume(params.fit, avoidTerms)
        : params.fit;
    const [hiringContext, contacts] = yield* Effect.all([
      companyHiringContextOf(db, params.organizationId, cleanJob, now),
      Contacts.contactsOfJob(db, params.organizationId, params.job.id),
    ]);
    const bankPrompt = InterviewPrep3.bankPrepPromptOf(params.bank, params.profile);
    const context =
      avoidTerms.length > 0
        ? PromptScrub.redactTrapTerms(bankPrompt.context, avoidTerms)
        : bankPrompt.context;
    const answer = yield* model
      .ask({
        instructions: InterviewPrep3.interviewPrepInstructions,
        context,
        question: InterviewPrep3.interviewPrepQuestionOf({
          job: cleanJob,
          fit: cleanFit,
          hiringContext,
          contacts,
        }),
        schema: InterviewPrep3.interviewPrepAnswerSchema,
        decode: InterviewPrep3.decodeInterviewPrepAnswer,
        maxTokens: prepTokens,
        effort: 'medium',
      })
      .pipe(Effect.result);
    if (Result.isFailure(answer)) {
      return { problem: 'unreadable' as const } satisfies DraftPrepOutcome;
    }
    const missingTechs = (cleanFit?.technologies ?? [])
      .filter((tech) => tech.count === 0)
      .map((tech) => tech.name);
    const prep = InterviewPrep3.checkedInterviewPrep(answer.success.output, bankPrompt, {
      title: cleanJob.title,
      company: cleanJob.company,
      posting: cleanJob.posting,
      hiringContext,
      missingTechs,
      avoidTerms,
    });
    if (
      prep.roleProblems.length === 0 &&
      prep.questions.length === 0 &&
      prep.hiringManagerNote === ''
    ) {
      return { problem: 'unreadable' as const } satisfies DraftPrepOutcome;
    }
    return { problem: '' as const, prep } satisfies DraftPrepOutcome;
  });
}

function verifyPrepGuard(
  tx: SqlDatabase,
  currentJob: JobRow,
  currentFit: FitRow | null,
  startGuard: ResumeGuardSnapshot,
  expectedListing: ListingSnapshot,
  allowFlagged: boolean,
) {
  return Effect.gen(function* () {
    const rawGuard = PromptGuardModule.resumeGuardSnapshotOf(currentJob, currentFit);
    const rawMismatch = PromptGuardModule.resumeGuardMismatch(startGuard, rawGuard, allowFlagged, {
      requireRatedFit: false,
    });
    if (currentJob.promptAlerts.length > PromptRules.promptAlertLimits.alerts) {
      return { guardFailed: rawMismatch, changes: [] as const };
    }
    const synced = yield* JobAlerts.syncJobAlerts(tx, currentJob, [], expectedListing, currentFit);
    const syncedGuard = PromptGuardModule.resumeGuardSnapshotOf(synced.job, currentFit);
    const guardFailed =
      rawMismatch ||
      PromptGuardModule.resumeGuardMismatch(startGuard, syncedGuard, allowFlagged, {
        requireRatedFit: false,
      });
    return { guardFailed, changes: synced.changes };
  });
}

/**
 * Generates grounded private interview prep for one job, re-checking listing
 * guards, alerts, and bank versions before committing.
 */
export const writeInterviewPrep = JobsModule.defineJob(
  InterviewPrep.writeInterviewPrepJob,
  ({ jobId, allowFlagged }, context) =>
    Effect.gen(function* () {
      const { organizationId } = context;
      if (organizationId === null) {
        return;
      }
      const db = yield* DatabaseModule.Database;
      const [job, prep, fit, bank, profile] = yield* Effect.all([
        Jobs.findJob(db, organizationId, jobId),
        InterviewPrepModule.findInterviewPrep(db, organizationId, jobId),
        Fits.findFit(db, organizationId, jobId),
        bankRecordsOf(db, organizationId),
        profileRecordOf(db, organizationId),
      ]);
      if (
        !job ||
        prep?.state !== 'writing' ||
        prepRunId(organizationId, jobId, prep.updatedAt) !== context.jobId
      ) {
        return;
      }
      const startGuard = PromptGuardModule.resumeGuardSnapshotOf(job, fit);
      const startVersion = bankPrepVersionOf(bank, profile, fit);
      const expectedListing = JobAlerts.listingSnapshotOf(job);
      const outcome = yield* draftInterviewPrepOutcome({
        organizationId,
        job,
        fit: fit ?? null,
        bank,
        profile,
        allowFlagged: allowFlagged === true,
      });
      yield* Publication.commitAsSystem(organizationId, `prep:${context.jobId}:end`, (tx) =>
        Effect.gen(function* () {
          const [current, currentJob, currentFit, latestBank, latestProfile] = yield* Effect.all([
            InterviewPrepModule.findInterviewPrep(tx, organizationId, jobId),
            Jobs.findJob(tx, organizationId, jobId),
            Fits.findFit(tx, organizationId, jobId),
            bankRecordsOf(tx, organizationId),
            profileRecordOf(tx, organizationId),
          ]);
          if (
            current?.state !== 'writing' ||
            !currentJob ||
            prepRunId(organizationId, jobId, current.updatedAt) !== context.jobId
          ) {
            return [];
          }
          const { guardFailed, changes } = yield* verifyPrepGuard(
            tx,
            currentJob,
            currentFit ?? null,
            startGuard,
            expectedListing,
            allowFlagged === true,
          );
          const changed = startVersion !== bankPrepVersionOf(latestBank, latestProfile, currentFit);
          const failed = outcome.problem !== '' || changed || guardFailed;
          const failureProblem: FitProblem = guardFailed
            ? 'refused'
            : outcome.problem || 'unreadable';
          const fresh = !failed && outcome.prep ? outcome.prep : undefined;
          const bankVersion = Tree.bankVersionOf(
            latestBank.roles,
            latestBank.projects,
            latestBank.facts,
            latestBank.technologies,
          );
          return [
            ...changes,
            InterviewPrepModule.interviewPrepChange(
              yield* InterviewPrepModule.saveInterviewPrep(tx, {
                ...current,
                ...(fresh
                  ? {
                      roleProblems: [...fresh.roleProblems],
                      questions: [...fresh.questions],
                      hiringManagerNote: fresh.hiringManagerNote,
                      hiringManagerFactIds: [...fresh.hiringManagerFactIds],
                      bankVersion: InterviewPrepGrounding.withHiringManagerBasis(
                        bankVersion,
                        fresh.hiringManagerBasis,
                      ),
                    }
                  : {}),
                state: fresh ? 'ready' : 'failed',
                problem: fresh ? '' : failureProblem,
                updatedAt: new Date(
                  Math.max(yield* Clock.currentTimeMillis, current.updatedAt.getTime() + 1),
                ),
              }),
            ),
          ];
        }),
      );
    }),
);

/** Queues an exclusive interview-prep run identified by `prepRunId` so stale workers cannot overwrite it. */
export function queueInterviewPrep(
  db: SqlDatabase,
  organizationId: string,
  jobId: string,
  allowFlagged: boolean,
  auto = false,
) {
  return Effect.gen(function* () {
    const current = yield* InterviewPrepModule.findInterviewPrep(db, organizationId, jobId);
    const now = yield* Clock.currentTimeMillis;
    const running =
      current?.state === 'writing' &&
      now - current.updatedAt.getTime() < InterviewPrep.interviewPrepLimits.stoppedAfterMs;
    if (running || (auto && current?.state === 'ready')) {
      return [];
    }
    const startedAt = new Date(Math.max(now, (current?.updatedAt.getTime() ?? 0) + 1));
    const outbox = yield* JobsModule.Outbox;
    yield* outbox.enqueue(
      db,
      writeInterviewPrep,
      { jobId, allowFlagged },
      { id: prepRunId(organizationId, jobId, startedAt), organizationId },
    );
    return [
      InterviewPrepModule.interviewPrepChange(
        yield* InterviewPrepModule.saveInterviewPrep(db, {
          id: jobId,
          organizationId,
          state: 'writing',
          problem: '',
          roleProblems: current?.roleProblems ?? [],
          questions: current?.questions ?? [],
          hiringManagerNote: current?.hiringManagerNote ?? '',
          hiringManagerFactIds: current?.hiringManagerFactIds ?? [],
          bankVersion: current?.bankVersion ?? '',
          updatedAt: startedAt,
        }),
      ),
    ];
  });
}
