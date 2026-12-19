import { isSideRole } from '@repo/bank/contract/role-kind';
import { bankTree, bankVersionOf } from '@repo/bank/contract/tree';
import { pointsOf } from '@repo/jobs/contract/fit-checks';
import type { FitProblem } from '@repo/jobs/contract/problems';
import {
  allAvoidTermsOf,
  hasJobAlerts,
  scrubListingWithAlerts,
  unboundedJobFitAlerts,
} from '@repo/jobs/contract/prompt-guard';
import { generalResumeId, resumeLimits, writeResumeJob } from '@repo/jobs/contract/resume';
import type { ResumeLine } from '@repo/jobs/contract/resume';
import { normalized } from '@repo/jobs/contract/resume-claims';
import { basisOf, groundingOf } from '@repo/jobs/contract/resume-grounding';
import { listingSnapshotOf } from '@repo/jobs/jobs/job-alerts';
import { commitWriteResult, resumeSourcesOf, versionOf } from '@repo/jobs/jobs/write-resume-commit';
import { findFit, pointsOfRow } from '@repo/jobs/repo/fits';
import { findJob } from '@repo/jobs/repo/jobs';
import { findResume, resumeChange, saveResume } from '@repo/jobs/repo/resumes';
import type { JobRow, ResumeRow } from '@repo/jobs/repo/schema';
import type { BankRecords } from '@repo/jobs/service/fit';
import { resumeGuardSnapshotOf, sanitizeFitForResume } from '@repo/jobs/service/prompt-guard';
import { judged, storedLines } from '@repo/jobs/service/resume';
import type { ResumeProfile } from '@repo/jobs/service/resume';
import { omittedFactIdsOf, planResume } from '@repo/jobs/service/resume-plan';
import { coveredLines } from '@repo/jobs/service/resume-points';
import { refusalsOf, writtenBullets, writtenSummary } from '@repo/jobs/service/resume-run';
import { monthText, roleHeaderOf } from '@repo/jobs/service/resume-slots';
import type { TargetJob } from '@repo/jobs/service/resume-slots';
import { Model } from '@repo/model/service/model';
import { Database } from '@repo/sync/service/database';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { defineJob, Outbox } from '@repo/sync/service/jobs';
import { commitAsSystem } from '@repo/sync/service/system-write';
import { Clock, Effect } from 'effect';

type Fit = NonNullable<Effect.Success<ReturnType<typeof findFit>>>;

export const resumeGroundingOf = (db: DrizzleDatabase, organizationId: string, id: string) =>
  resumeSourcesOf(db, organizationId, id).pipe(
    Effect.map((sources) => ({
      ...sources,
      grounding: groundingOf({ ...sources.bank, profile: sources.profile }),
    })),
  );

/** The words of the posting that the bank holds: the technologies of the rating with projects behind them. */
const vocabularyOf = (fit: Fit) =>
  fit.technologies
    .filter((technology) => technology.count > 0)
    .map((technology) => technology.name);

/** The jobs a summary may name, newest first, with the month the earliest one started. */
function careerOf(bank: BankRecords) {
  const jobs = bankTree(bank.roles, bank.projects, bank.facts)
    .roles.map((node) => node.role)
    .filter((role) => !isSideRole(role) && role.resumeRole !== 'omit');
  const starts = jobs.map((role) => role.start).filter((start) => /^\d{4}-\d{2}$/u.test(start));
  return {
    roles: jobs.map(roleHeaderOf),
    since: starts.length > 0 ? monthText(starts.toSorted()[0] ?? '') : '',
  };
}

/** The schools and certifications as lines of the summary's question. */
const credentialsOf = (bank: BankRecords) => [
  ...(bank.education ?? []).map(
    (school) =>
      `Education: ${[school.school, school.degree, school.field, school.honors].filter((part) => part.trim()).join(', ')}`,
  ),
  ...(bank.certifications ?? []).map(
    (item) =>
      `Certification: ${[item.name, item.issuer, item.year].filter((part) => part.trim()).join(', ')}`,
  ),
];

/**
 * Writes the lines of a rated job or the general resume: the plan of `resume-plan.ts`, the
 * writer's calls on its slots with the check and one rewrite, a line from
 * its strongest fact for each backed point that no kept bullet answers when
 * the rating read the bank as it is now, then the summary from the bullets.
 */
const writtenLines = (
  job: TargetJob | null,
  fit: Fit | null,
  bank: BankRecords,
  profile: ResumeProfile,
  avoidTerms: ReadonlyArray<string> = [],
) =>
  Effect.gen(function* () {
    const points = fit ? pointsOf(pointsOfRow(fit)) : [];
    const asOf = new Date(yield* Clock.currentTimeMillis).toISOString().slice(0, 7);
    const plan = planResume(bank, fit ?? { technologies: [] }, points, asOf);
    const grounding = groundingOf({ ...bank, profile });
    const written = yield* writtenBullets(plan, {
      bank,
      job,
      vocabulary: fit ? vocabularyOf(fit) : [],
      grounding,
      profile,
      avoidTerms,
    });
    if (written.problem !== '') {
      return written;
    }
    // A rating of an older bank may cite facts that no longer say its points, so code adds no line from it.
    const current =
      fit?.bankVersion === bankVersionOf(bank.roles, bank.projects, bank.facts, bank.technologies);
    const bullets = coveredLines(written.lines, current ? points : [], grounding, profile, {
      backfill: new Set(
        plan.slots.filter((slot) => slot.reason === 'backfill').flatMap((slot) => slot.factIds),
      ),
      omitted: omittedFactIdsOf(bank),
      budgets: plan.budgets,
    });
    if (bullets.length === 0) {
      return { problem: 'unreadable' as const, lines: [] };
    }
    const sideBullets = new Set(
      bullets.flatMap((line, at) => {
        const places = grounding.placesOf(line.factIds);
        return places.has('side') || places.has('none') ? [at] : [];
      }),
    );
    const summary = yield* writtenSummary(
      {
        job,
        // Pass only matched strengths (not raw summary/gaps prose) so the model does not echo missing skills or target titles.
        rating: fit
          ? JSON.stringify({
              score: fit.score,
              ...(fit.roleProblem ? { roleProblem: fit.roleProblem } : {}),
              ...(fit.hiringContext ? { hiringContext: fit.hiringContext } : {}),
              strengths: fit.strengths.map((strength) => strength.text),
            })
          : '',
        headline: profile.headline,
        pitch: profile.pitch,
        howIWork: profile.howIWork ?? '',
        ...careerOf(bank),
        credentials: credentialsOf(bank),
        bullets,
        sideBullets,
        avoidTerms,
      },
      grounding,
      profile,
    );
    const howIWork = normalized(profile.howIWork ?? '');
    const workLine =
      howIWork &&
      summary.length < resumeLimits.summary &&
      !summary.some((line) => normalized(line.text) === howIWork)
        ? [
            {
              part: 'Summary' as const,
              text: howIWork,
              factIds: [],
              basis: basisOf(grounding.sourcesOf({ part: 'Summary', factIds: [] }) ?? []),
            },
          ]
        : [];
    return { problem: '' as const, lines: [...summary, ...workLine, ...bullets] };
  });

/**
 * Checks the owner's reworded lines that wait as `checking`, and commits
 * each verdict to the line that still holds the text it read. A refused
 * line becomes its fact as written, with the refusal.
 */
const checkEdits = (organizationId: string, jobId: string, current: ResumeRow, key: string) =>
  Effect.gen(function* () {
    const pending = current.lines.flatMap((line, index) =>
      line.checking ? [{ line, index }] : [],
    );
    if (pending.length === 0) {
      return;
    }
    const { grounding, profile } = yield* resumeGroundingOf(yield* Database, organizationId, jobId);
    const checks = pending.map(({ line, index }) => ({
      line,
      index,
      judged: judged({ part: line.part, text: line.text, factIds: line.factIds }, grounding),
    }));
    const model = yield* Model;
    const refusalOf = model.connected
      ? yield* refusalsOf(
          checks.flatMap((check) => (check.judged.kind === 'reword' ? [check.judged] : [])),
        )
      : () => 'The studio model is not connected, so it could not check this line.';
    yield* commitAsSystem(organizationId, key, (tx) =>
      Effect.gen(function* () {
        const latest = yield* findResume(tx, organizationId, jobId);
        if (!latest || latest.state === 'writing') {
          return [];
        }
        const lines: Array<ResumeLine | null> = [...latest.lines];
        for (const check of checks) {
          const now = lines[check.index];
          if (now?.checking && now.text === check.line.text) {
            lines[check.index] =
              storedLines([check.judged], refusalOf, grounding, profile)[0] ?? null;
          }
        }
        return [
          resumeChange(
            yield* saveResume(tx, {
              ...latest,
              lines: lines.filter((line): line is ResumeLine => line !== null),
              updatedAt: new Date(yield* Clock.currentTimeMillis),
            }),
          ),
        ];
      }),
    );
  });

const failedOutcome = (
  problem: FitProblem,
): { readonly problem: FitProblem; readonly lines: ReadonlyArray<ResumeLine> } => ({
  problem,
  lines: [],
});

function draftWriteOutcome(
  modelConnected: boolean,
  bank: BankRecords,
  profile: ResumeProfile,
  general: boolean,
  job: JobRow | null,
  fit: Fit | null,
  alerts: ReturnType<typeof unboundedJobFitAlerts>,
  startGuard: ReturnType<typeof resumeGuardSnapshotOf> | null,
  allowFlagged: boolean,
) {
  return Effect.gen(function* () {
    if (startGuard?.hasAlerts && !allowFlagged) {
      return failedOutcome('refused');
    }
    if (!modelConnected) {
      return failedOutcome('not-connected');
    }
    if (!bank.facts.some((fact) => fact.text.trim() !== '')) {
      return failedOutcome('empty-bank');
    }
    if (general) {
      return yield* writtenLines(null, null, bank, profile);
    }
    if (job && fit?.state === 'rated') {
      const avoidTerms = allAvoidTermsOf(alerts);
      const cleanJob = alerts.length > 0 ? scrubListingWithAlerts(job, alerts) : job;
      const cleanFit = alerts.length > 0 ? sanitizeFitForResume(fit, avoidTerms) : fit;
      return yield* writtenLines(
        { title: cleanJob.title, company: cleanJob.company },
        cleanFit,
        bank,
        profile,
        avoidTerms,
      );
    }
    return failedOutcome('unreadable');
  });
}

/**
 * Writes a job or general resume, or checks the owner's reworded lines when
 * the resume is not writing. The model is asked only when it is connected
 * and the bank holds a fact. A failed run keeps the lines of the last good
 * one, so a rewrite never wipes a resume the owner edited. A bank, fit, or
 * listing guard that changed during the run fails cleanly without overwriting lines.
 */
export const writeResumes = defineJob(writeResumeJob, ({ jobId, allowFlagged }, context) =>
  Effect.gen(function* () {
    const { organizationId } = context;
    if (organizationId === null) {
      return;
    }
    const db = yield* Database;
    const general = jobId === generalResumeId;
    const job = general ? null : yield* findJob(db, organizationId, jobId);
    const resume = yield* findResume(db, organizationId, jobId);
    if ((!general && !job) || !resume) {
      return;
    }
    if (resume.state !== 'writing') {
      yield* checkEdits(organizationId, jobId, resume, `resume:${context.jobId}:check`);
      return;
    }
    const fit = general ? null : yield* findFit(db, organizationId, jobId);
    const alerts = job ? unboundedJobFitAlerts(job, fit) : [];
    const startGuard = job ? resumeGuardSnapshotOf(job, fit) : null;
    const expectedListing = job ? listingSnapshotOf(job) : undefined;
    const model = yield* Model;
    const { bank, profile } = yield* resumeSourcesOf(db, organizationId, jobId);
    const { problem, lines } = yield* draftWriteOutcome(
      model.connected,
      bank,
      profile,
      general,
      job,
      fit,
      alerts,
      startGuard,
      allowFlagged === true,
    );
    yield* commitWriteResult(organizationId, jobId, `resume:${context.jobId}:end`, {
      problem,
      lines,
      bank,
      version: versionOf(bank, profile),
      startGuard,
      expectedListing,
      allowFlagged: allowFlagged === true,
    });
  }),
);

/** Asks for a run of the resume after the commit: a write when it is writing, else the check of the owner's lines. */
export function queueRun(
  db: DrizzleDatabase,
  organizationId: string,
  id: string,
  key: string,
  allowFlagged = false,
) {
  return Effect.gen(function* () {
    const outbox = yield* Outbox;
    const payload = { jobId: id, ...(allowFlagged ? { allowFlagged: true } : {}) };
    yield* outbox.enqueue(db, writeResumes, payload, { id: key, organizationId });
  });
}

const canQueueJob = (
  db: DrizzleDatabase,
  organizationId: string,
  id: string,
  auto: boolean,
  allowFlagged: boolean,
) =>
  id === generalResumeId
    ? Effect.succeed(true)
    : Effect.gen(function* () {
        const fit = yield* findFit(db, organizationId, id);
        const job = yield* findJob(db, organizationId, id);
        if (!job || fit?.state !== 'rated') {
          return false;
        }
        return (
          !(auto && fit.depth === 'quick') &&
          !(auto && (fit.stops ?? []).length > 0) &&
          !(hasJobAlerts(job, fit) && (auto || !allowFlagged))
        );
      });

/**
 * Marks the general resume or the resume of a rated job as writing and asks for the run after the
 * commit. Flagged listings NEVER auto-generate, and hard-stopped jobs NEVER auto-generate when saved.
 * Manual writes on flagged listings require `allowFlagged`.
 */
export function queueResume(
  db: DrizzleDatabase,
  organizationId: string,
  id: string,
  key: string,
  auto: boolean,
  allowFlagged = false,
) {
  return Effect.gen(function* () {
    if (!(yield* canQueueJob(db, organizationId, id, auto, allowFlagged))) {
      return [];
    }
    const current = yield* findResume(db, organizationId, id);
    const now = yield* Clock.currentTimeMillis;
    const running =
      current?.state === 'writing' &&
      now - current.updatedAt.getTime() < resumeLimits.stoppedAfterMs;
    if (running || (auto && (current?.lines.length ?? 0) > 0)) {
      return [];
    }
    yield* queueRun(db, organizationId, id, key, allowFlagged);
    return [
      resumeChange(
        yield* saveResume(db, {
          id,
          organizationId,
          state: 'writing',
          problem: '',
          lines: current?.lines ?? [],
          snapshots: current?.snapshots ?? [],
          bankVersion: current?.bankVersion ?? '',
          updatedAt: new Date(now),
        }),
      ),
    ];
  });
}
