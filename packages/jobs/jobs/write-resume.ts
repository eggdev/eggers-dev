import * as RoleKind from '@repo/bank/contract/role-kind';
import * as Tree from '@repo/bank/contract/tree';
import * as FitChecks from '@repo/jobs/contract/fit-checks';
import type { FitProblem } from '@repo/jobs/contract/problems';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import * as Resume from '@repo/jobs/contract/resume';
import type { ResumeLine } from '@repo/jobs/contract/resume';
import type * as ResumeDocument from '@repo/jobs/contract/resume-document';
import * as ResumeGrounding from '@repo/jobs/contract/resume-grounding';
import * as ResumeRoles from '@repo/jobs/contract/resume-roles';
import * as CheckResumeEdit from '@repo/jobs/jobs/check-resume-edit';
import * as JobAlerts from '@repo/jobs/jobs/job-alerts';
import * as WriteResumeCommit from '@repo/jobs/jobs/write-resume-commit';
import * as Fits from '@repo/jobs/repo/fits';
import * as Jobs from '@repo/jobs/repo/jobs';
import * as Resumes from '@repo/jobs/repo/resumes';
import type { ResumeRow } from '@repo/jobs/repo/rows-fits';
import type { JobRow } from '@repo/jobs/repo/rows-jobs';
import type { BankRecords } from '@repo/jobs/service/fit';
import * as PromptGuardModule from '@repo/jobs/service/prompt-guard';
import * as Publication from '@repo/jobs/service/publication.server';
import * as ResumeModule from '@repo/jobs/service/resume';
import type { ResumeProfile } from '@repo/jobs/service/resume';
import * as ResumeBaseline from '@repo/jobs/service/resume-baseline';
import * as ResumeHuman from '@repo/jobs/service/resume-human';
import * as ResumePlan from '@repo/jobs/service/resume-plan';
import { coveredLines } from '@repo/jobs/service/resume-points';
import * as ResumeRun from '@repo/jobs/service/resume-run';
import * as ResumeSlots from '@repo/jobs/service/resume-slots';
import type { TargetJob } from '@repo/jobs/service/resume-slots';
import * as ModelModule from '@repo/model/service/model';
import * as DatabaseModule from '@repo/sync/service/database';
import type { SqlDatabase } from '@repo/sync/service/database';
import * as JobsModule from '@repo/sync/service/jobs';
import { Clock, Effect } from 'effect';

type Fit = NonNullable<Effect.Success<ReturnType<typeof Fits.findFit>>>;

export const resumeGroundingOf = (db: SqlDatabase, organizationId: string, id: string) =>
  WriteResumeCommit.resumeSourcesOf(db, organizationId, id).pipe(
    Effect.map((sources) => ({
      ...sources,
      grounding: ResumeGrounding.groundingOf({ ...sources.bank, profile: sources.profile }),
    })),
  );

/** The jobs a summary may name, newest first, with the month the earliest one started. */
function careerOf(bank: BankRecords) {
  const jobs = bank.roles
    .filter((role) => !RoleKind.isSideRole(role) && role.resumeRole !== 'omit')
    .toSorted(ResumeRoles.newestFirst);
  const starts = jobs.map((role) => role.start).filter((start) => /^\d{4}-\d{2}$/u.test(start));
  return {
    roles: jobs.map(ResumeSlots.roleHeaderOf),
    since: starts.length > 0 ? ResumeSlots.monthText(starts.toSorted()[0] ?? '') : '',
  };
}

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
  baseline: ResumeRow | null = null,
  fullProfile?: ResumeDocument.ResumeSources['profile'],
  voice = '',
) =>
  Effect.gen(function* () {
    const points = fit ? FitChecks.pointsOf(Fits.pointsOfRow(fit)) : [];
    const asOf = new Date(yield* Clock.currentTimeMillis).toISOString().slice(0, 7);
    const grounding = ResumeGrounding.groundingOf({ ...bank, profile });
    const baselineLines = ResumeBaseline.baselineLinesOf(baseline, grounding, avoidTerms);
    const plan = ResumePlan.planResume(
      bank,
      fit ?? { technologies: [] },
      points,
      asOf,
      baselineLines.size > 0 ? new Set(baselineLines.keys()) : undefined,
    );
    const writeContext = {
      bank,
      job,
      vocabulary: fit ? ResumeSlots.vocabularyOf(fit) : [],
      grounding,
      profile,
      voice,
      avoidTerms,
      baselineLines,
    };
    const written = yield* ResumeRun.writtenBullets(plan, writeContext);
    if (written.problem !== '') {
      return written;
    }
    // A rating of an older bank may cite facts that no longer say its points, so code adds no line from it.
    const current =
      fit?.bankVersion ===
      Tree.bankVersionOf(bank.roles, bank.projects, bank.facts, bank.technologies);
    const coveredPoints = current ? points : [];
    const bullets = coveredLines(written.lines, coveredPoints, grounding, profile, {
      backfill: new Set(
        plan.slots.filter((slot) => slot.reason === 'backfill').flatMap((slot) => slot.factIds),
      ),
      omitted: ResumePlan.omittedFactIdsOf(bank),
      budgets: plan.budgets,
      slotPeers: plan.slots.map((slot) => slot.factIds),
    });
    if (bullets.length === 0) {
      return { problem: 'unreadable' as const, lines: [] };
    }
    const career = careerOf(bank);
    const credentials = ResumeSlots.credentialsOf(bank);
    const ratingText = fit
      ? JSON.stringify({
          score: fit.score,
          ...(fit.roleProblem ? { roleProblem: fit.roleProblem } : {}),
          ...(fit.hiringContext ? { hiringContext: fit.hiringContext } : {}),
          strengths: fit.strengths.map((strength) => strength.text),
        })
      : '';
    const summaryPromptOf = (bulletLines: ReadonlyArray<ResumeLine>) => ({
      job,
      // Pass only matched strengths (not raw summary/gaps prose) so the model does not echo missing skills or target titles.
      rating: ratingText,
      headline: profile.headline,
      pitch: profile.pitch,
      howIWork: profile.howIWork ?? '',
      voice,
      ...career,
      credentials,
      bullets: bulletLines,
      sideBullets: new Set(
        bulletLines.flatMap((line, at) => {
          const places = grounding.placesOf(line.factIds);
          return places.has('side') || places.has('none') ? [at] : [];
        }),
      ),
      avoidTerms,
    });
    const summary = yield* ResumeRun.writtenSummary(summaryPromptOf(bullets), grounding, profile);
    return yield* ResumeHuman.enforceStrictlyHumanResume({
      summary,
      bullets,
      plan,
      writeContext,
      fullProfile,
      postingSkillKeys: (fit?.technologies ?? []).map((tech) => tech.key),
      coveredPoints,
      summaryPromptOf,
      grounding,
      profile,
    });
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
    const { grounding, profile } = yield* resumeGroundingOf(
      yield* DatabaseModule.Database,
      organizationId,
      jobId,
    );
    const checks = pending.map(({ line, index }) => ({
      line,
      index,
      judged: ResumeModule.judged(
        { part: line.part, text: line.text, factIds: line.factIds },
        grounding,
      ),
    }));
    const model = yield* ModelModule.Model;
    const refusalOf = model.connected
      ? yield* ResumeRun.refusalsOf(
          checks.flatMap((check) => (check.judged.kind === 'reword' ? [check.judged] : [])),
        )
      : () => 'The studio model is not connected, so it could not check this line.';
    yield* Publication.commitAsSystem(organizationId, key, (tx) =>
      Effect.gen(function* () {
        const latest = yield* Resumes.findResume(tx, organizationId, jobId);
        if (!latest || latest.state === 'writing' || Resumes.hasPendingLineEdit(latest)) {
          return [];
        }
        const lines: (ResumeLine | null)[] = [...latest.lines];
        let changed = false;
        for (const check of checks) {
          const now = lines[check.index];
          if (now?.checking && now.text === check.line.text) {
            changed = true;
            lines[check.index] =
              ResumeModule.storedLines([check.judged], refusalOf, grounding, profile)[0] ?? null;
          }
        }
        if (!changed) {
          return [];
        }
        return [
          Resumes.resumeChange(
            yield* Resumes.saveResume(tx, {
              ...latest,
              lines: lines.filter((line): line is ResumeLine => line !== null),
              updatedAt: Resumes.nextEditVersion(latest, yield* Clock.currentTimeMillis),
            }),
          ),
        ];
      }),
    );
  });

const empty = (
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
  alerts: ReturnType<typeof PromptGuard.unboundedJobFitAlerts>,
  startGuard: ReturnType<typeof PromptGuardModule.resumeGuardSnapshotOf> | null,
  allowFlagged: boolean,
  baseline: ResumeRow | null = null,
  fullProfile?: ResumeDocument.ResumeSources['profile'],
  voice = '',
) {
  return Effect.gen(function* () {
    if (startGuard?.hasAlerts && !allowFlagged) {
      return empty('refused');
    }
    if (!modelConnected) {
      return empty('not-connected');
    }
    if (!bank.facts.some((fact) => fact.text.trim() !== '')) {
      return empty('empty-bank');
    }
    if (general) {
      return yield* writtenLines(null, null, bank, profile, [], null, fullProfile, voice);
    }
    if (job && fit?.state === 'rated') {
      const avoidTerms = PromptGuard.allAvoidTermsOf(alerts);
      const cleanJob = alerts.length > 0 ? PromptGuard.scrubListingWithAlerts(job, alerts) : job;
      const cleanFit =
        alerts.length > 0 ? PromptGuardModule.sanitizeFitForResume(fit, avoidTerms) : fit;
      return yield* writtenLines(
        { title: cleanJob.title, company: cleanJob.company },
        cleanFit,
        bank,
        profile,
        avoidTerms,
        baseline,
        fullProfile,
        voice,
      );
    }
    return empty('unreadable');
  });
}

/**
 * Writes a job or general resume, or checks the owner's queued edit.
 * The model is asked only when it is connected
 * and the bank holds a fact. A failed run keeps the lines of the last good
 * one, so a rewrite never wipes a resume the owner edited. A bank, fit, or
 * listing guard that changed during the run fails cleanly without overwriting lines.
 */
export const writeResumes = JobsModule.defineJob(
  Resume.writeResumeJob,
  ({ jobId, allowFlagged, editVersion }, context) =>
    Effect.gen(function* () {
      const { organizationId } = context;
      if (organizationId === null) {
        return;
      }
      const db = yield* DatabaseModule.Database;
      const general = jobId === Resume.generalResumeId;
      const job = general ? null : yield* Jobs.findJob(db, organizationId, jobId);
      const resume = yield* Resumes.findResume(db, organizationId, jobId);
      if ((!general && !job) || !resume) {
        return;
      }
      if (editVersion) {
        yield* CheckResumeEdit.checkResumeEdit(resume, editVersion, `resume:${context.jobId}:edit`);
        return;
      }
      if (resume.state !== 'writing') {
        yield* checkEdits(organizationId, jobId, resume, `resume:${context.jobId}:check`);
        return;
      }
      const fit = general ? null : yield* Fits.findFit(db, organizationId, jobId);
      const alerts = job ? PromptGuard.unboundedJobFitAlerts(job, fit) : [];
      const startGuard = job ? PromptGuardModule.resumeGuardSnapshotOf(job, fit) : null;
      const expectedListing = job ? JobAlerts.listingSnapshotOf(job) : undefined;
      const model = yield* ModelModule.Model;
      const baseline = general
        ? null
        : yield* Resumes.findResume(db, organizationId, Resume.generalResumeId);
      const { bank, profile, fullProfile, voice } = yield* WriteResumeCommit.resumeSourcesOf(
        db,
        organizationId,
        jobId,
      );
      const { problem, lines } = yield* draftWriteOutcome(
        model.connected,
        bank,
        profile,
        general,
        job ?? null,
        fit ?? null,
        alerts,
        startGuard,
        allowFlagged === true,
        baseline ?? null,
        fullProfile,
        voice,
      );
      yield* WriteResumeCommit.commitWriteResult(
        organizationId,
        jobId,
        `resume:${context.jobId}:end`,
        {
          problem,
          lines,
          bank,
          writeStartedAt: resume.updatedAt,
          version: WriteResumeCommit.versionOf(bank, profile, fullProfile, voice),
          startGuard,
          expectedListing,
          allowFlagged: allowFlagged === true,
        },
      );
    }),
);

/** Asks for a run of the resume after the commit: a write when it is writing, else the check of the owner's lines. */
function queueRun(
  db: SqlDatabase,
  organizationId: string,
  id: string,
  key: string,
  allowFlagged = false,
) {
  return Effect.gen(function* () {
    const outbox = yield* JobsModule.Outbox;
    const payload = { jobId: id, ...(allowFlagged ? { allowFlagged: true } : {}) };
    yield* outbox.enqueue(db, writeResumes, payload, { id: key, organizationId });
  });
}

const canQueueJob = (
  db: SqlDatabase,
  organizationId: string,
  id: string,
  auto: boolean,
  allowFlagged: boolean,
) =>
  id === Resume.generalResumeId
    ? Effect.succeed(true)
    : Effect.gen(function* () {
        const fit = yield* Fits.findFit(db, organizationId, id);
        const job = yield* Jobs.findJob(db, organizationId, id);
        if (!job || fit?.state !== 'rated') {
          return false;
        }
        return (
          !(auto && fit.depth === 'quick') &&
          !(auto && (fit.stops ?? []).length > 0) &&
          !(PromptGuard.hasJobAlerts(job, fit) && (auto || !allowFlagged))
        );
      });

/**
 * Marks the general resume or the resume of a rated job as writing and asks for the run after the
 * commit. Flagged listings NEVER auto-generate, and hard-stopped jobs NEVER auto-generate when saved.
 * Manual writes on flagged listings require `allowFlagged`.
 */
export function queueResume(
  db: SqlDatabase,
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
    const current = yield* Resumes.findResume(db, organizationId, id);
    const now = yield* Clock.currentTimeMillis;
    const running =
      current?.state === 'writing' &&
      now - current.updatedAt.getTime() < Resume.resumeLimits.stoppedAfterMs;
    const checking = current && Resumes.hasPendingLineEdit(current);
    if (running || checking || (auto && (current?.lines.length ?? 0) > 0)) {
      return [];
    }
    yield* queueRun(db, organizationId, id, key, allowFlagged);
    return [
      Resumes.resumeChange(
        yield* Resumes.saveResume(db, {
          id,
          organizationId,
          state: 'writing',
          problem: '',
          lines: current?.lines ?? [],
          snapshots: current?.snapshots ?? [],
          bankVersion: current?.bankVersion ?? '',
          updatedAt: current ? Resumes.nextEditVersion(current, now) : new Date(now),
        }),
      ),
    ];
  });
}
