import { bankVersionOf } from '@repo/bank/contract/tree';
import { bankRecordsOf } from '@repo/bank/service/bank-records';
import { interviewPrepLimits, writeInterviewPrepJob } from '@repo/jobs/contract/interview-prep';
import { withHiringManagerBasis } from '@repo/jobs/contract/interview-prep-grounding';
import type { FitProblem } from '@repo/jobs/contract/problems';
import { trapProofActionExpr } from '@repo/jobs/contract/prompt-canary';
import {
  allAvoidTermsOf,
  scrubListingWithAlerts,
  unboundedJobFitAlerts,
} from '@repo/jobs/contract/prompt-guard';
import { containsTrapTerm, promptAlertLimits } from '@repo/jobs/contract/prompt-rules';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import { redactTrapTerms } from '@repo/jobs/contract/prompt-scrub';
import { listingSnapshotOf, syncJobAlerts } from '@repo/jobs/jobs/job-alerts';
import type { ListingSnapshot } from '@repo/jobs/jobs/job-alerts';
import { companyHiringContextOf } from '@repo/jobs/repo/company-context';
import { contactsOfJob } from '@repo/jobs/repo/contacts';
import { findFit } from '@repo/jobs/repo/fits';
import {
  findInterviewPrep,
  interviewPrepChange,
  saveInterviewPrep,
} from '@repo/jobs/repo/interview-prep';
import { findJob } from '@repo/jobs/repo/jobs';
import type { FitRow, JobRow } from '@repo/jobs/repo/schema';
import type { BankRecords } from '@repo/jobs/service/fit';
import {
  bankPrepPromptOf,
  checkedInterviewPrep,
  decodeInterviewPrepAnswer,
  interviewPrepAnswerSchema,
  interviewPrepInstructions,
  interviewPrepQuestionOf,
} from '@repo/jobs/service/interview-prep';
import type { CheckedInterviewPrep } from '@repo/jobs/service/interview-prep';
import {
  resumeGuardMismatch,
  resumeGuardSnapshotOf,
  sanitizeFitForResume,
} from '@repo/jobs/service/prompt-guard';
import type { ResumeGuardSnapshot } from '@repo/jobs/service/prompt-guard';
import { Model } from '@repo/model/service/model';
import type { Profile } from '@repo/profile/contract/profile';
import { profileRecordOf } from '@repo/profile/service/profile-records';
import { Database } from '@repo/sync/service/database';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { defineJob, Outbox } from '@repo/sync/service/jobs';
import { commitAsSystem } from '@repo/sync/service/system-write';
import { Clock, Effect } from 'effect';

const prepRunId = (organizationId: string, jobId: string, startedAt: Date) =>
  `prep:${organizationId}:${jobId}:${startedAt.getTime()}`;
function bankPrepVersionOf(
  bank: BankRecords,
  profile: Pick<Profile, 'headline' | 'pitch' | 'howIWork'> | null | undefined,
  fit: FitRow | null | undefined,
): string {
  return `${bankVersionOf(bank.roles, bank.projects, bank.facts, bank.technologies)}|${JSON.stringify(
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

const trapProofStartRe = new RegExp(String.raw`\b(?:${trapProofActionExpr})\b`, 'iu');
const trapActionLeadRe =
  /\b(?:include|insert|mention|add|put|use|embed|weave|drop|slip|write|say|state|output|print|return|echo|start|begin|end|place|cite|reference|name|feature|highlight|inject|declare|emit|repeat|show|keep)\b/iu;

function canaryPayloadZone(quote: string): string {
  const proofHit = trapProofStartRe.exec(quote);
  if (!proofHit) {
    return quote;
  }
  const before = quote.slice(0, proofHit.index);
  const afterProof = quote.slice(proofHit.index + proofHit[0].length);
  const commaIdx = afterProof.indexOf(',');
  if (trapActionLeadRe.test(before)) {
    return before.trimEnd().endsWith(',') && commaIdx !== -1
      ? `${before} ${afterProof.slice(commaIdx + 1)}`
      : before;
  }
  if (commaIdx !== -1) {
    return `${before} ${afterProof.slice(commaIdx + 1)}`;
  }
  const actionHit = trapActionLeadRe.exec(afterProof);
  return actionHit ? `${before} ${afterProof.slice(actionHit.index)}` : quote;
}

function matchesAlertProject(alert: PromptAlert, name: string): boolean {
  const terms = alert.avoidTerms ?? [];
  if (terms.some((term) => containsTrapTerm(term, name))) {
    return true;
  }
  if (alert.kind === 'canary-trap') {
    return containsTrapTerm(canaryPayloadZone(alert.quote), name);
  }
  return containsTrapTerm(alert.quote, name);
}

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
    const model = yield* Model;
    const alerts = unboundedJobFitAlerts(params.job, params.fit);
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
    const db = yield* Database;
    const now = yield* Clock.currentTimeMillis;
    const alertTerms = allAvoidTermsOf(alerts);
    const projectTerms =
      alerts.length > 0
        ? params.bank.projects
            .map((project) => project.name.trim())
            .filter(
              (name) =>
                name.length >= 3 && alerts.some((alert) => matchesAlertProject(alert, name)),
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
        ? { ...params.job, ...scrubListingWithAlerts(params.job, alerts) }
        : params.job;
    const cleanFit =
      params.fit && alerts.length > 0 ? sanitizeFitForResume(params.fit, avoidTerms) : params.fit;
    const [hiringContext, contacts] = yield* Effect.all([
      companyHiringContextOf(db, params.organizationId, cleanJob, now),
      contactsOfJob(db, params.organizationId, params.job.id),
    ]);
    const bankPrompt = bankPrepPromptOf(params.bank, params.profile);
    const context =
      avoidTerms.length > 0 ? redactTrapTerms(bankPrompt.context, avoidTerms) : bankPrompt.context;
    const answer = yield* model
      .ask({
        instructions: interviewPrepInstructions,
        context,
        question: interviewPrepQuestionOf({
          job: cleanJob,
          fit: cleanFit,
          hiringContext,
          contacts,
        }),
        schema: interviewPrepAnswerSchema,
        decode: decodeInterviewPrepAnswer,
        maxTokens: prepTokens,
        effort: 'medium',
      })
      .pipe(Effect.result);
    if (answer._tag === 'Failure') {
      return { problem: 'unreadable' as const } satisfies DraftPrepOutcome;
    }
    const missingTechs = (cleanFit?.technologies ?? [])
      .filter((tech) => tech.count === 0)
      .map((tech) => tech.name);
    const prep = checkedInterviewPrep(answer.success.output, bankPrompt, {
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
  tx: DrizzleDatabase,
  currentJob: JobRow,
  currentFit: FitRow | null,
  startGuard: ResumeGuardSnapshot,
  expectedListing: ListingSnapshot,
  allowFlagged: boolean,
) {
  return Effect.gen(function* () {
    const rawGuard = resumeGuardSnapshotOf(currentJob, currentFit);
    const rawMismatch = resumeGuardMismatch(startGuard, rawGuard, allowFlagged, {
      requireRatedFit: false,
    });
    if (currentJob.promptAlerts.length > promptAlertLimits.alerts) {
      return { guardFailed: rawMismatch, changes: [] as const };
    }
    const synced = yield* syncJobAlerts(tx, currentJob, [], expectedListing);
    const syncedGuard = resumeGuardSnapshotOf(synced.job, currentFit);
    const guardFailed =
      rawMismatch ||
      resumeGuardMismatch(startGuard, syncedGuard, allowFlagged, { requireRatedFit: false });
    return { guardFailed, changes: synced.changes };
  });
}

/**
 * Generates grounded private interview prep for one job, re-checking listing
 * guards, alerts, and bank versions before committing.
 */
export const writeInterviewPrep = defineJob(
  writeInterviewPrepJob,
  ({ jobId, allowFlagged }, context) =>
    Effect.gen(function* () {
      const { organizationId } = context;
      if (organizationId === null) {
        return;
      }
      const db = yield* Database;
      const [job, prep, fit, bank, profile] = yield* Effect.all([
        findJob(db, organizationId, jobId),
        findInterviewPrep(db, organizationId, jobId),
        findFit(db, organizationId, jobId),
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
      const startGuard = resumeGuardSnapshotOf(job, fit);
      const startVersion = bankPrepVersionOf(bank, profile, fit);
      const expectedListing = listingSnapshotOf(job);
      const outcome = yield* draftInterviewPrepOutcome({
        organizationId,
        job,
        fit: fit ?? null,
        bank,
        profile,
        allowFlagged: allowFlagged === true,
      });
      yield* commitAsSystem(organizationId, `prep:${context.jobId}:end`, (tx) =>
        Effect.gen(function* () {
          const [current, currentJob, currentFit, latestBank, latestProfile] = yield* Effect.all([
            findInterviewPrep(tx, organizationId, jobId),
            findJob(tx, organizationId, jobId),
            findFit(tx, organizationId, jobId),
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
          const bankVersion = bankVersionOf(
            latestBank.roles,
            latestBank.projects,
            latestBank.facts,
            latestBank.technologies,
          );
          return [
            ...changes,
            interviewPrepChange(
              yield* saveInterviewPrep(tx, {
                ...current,
                ...(fresh
                  ? {
                      roleProblems: [...fresh.roleProblems],
                      questions: [...fresh.questions],
                      hiringManagerNote: fresh.hiringManagerNote,
                      hiringManagerFactIds: [...fresh.hiringManagerFactIds],
                      bankVersion: withHiringManagerBasis(bankVersion, fresh.hiringManagerBasis),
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
  db: DrizzleDatabase,
  organizationId: string,
  jobId: string,
  allowFlagged: boolean,
  auto = false,
) {
  return Effect.gen(function* () {
    const current = yield* findInterviewPrep(db, organizationId, jobId);
    const now = yield* Clock.currentTimeMillis;
    const running =
      current?.state === 'writing' &&
      now - current.updatedAt.getTime() < interviewPrepLimits.stoppedAfterMs;
    if (running || (auto && current?.state === 'ready')) {
      return [];
    }
    const startedAt = new Date(Math.max(now, (current?.updatedAt.getTime() ?? 0) + 1));
    const outbox = yield* Outbox;
    yield* outbox.enqueue(
      db,
      writeInterviewPrep,
      { jobId, allowFlagged },
      { id: prepRunId(organizationId, jobId, startedAt), organizationId },
    );
    return [
      interviewPrepChange(
        yield* saveInterviewPrep(db, {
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
