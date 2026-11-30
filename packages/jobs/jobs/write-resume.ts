import { bankVersionOf } from '@repo/bank/contract/tree';
import { bankRecordsOf } from '@repo/bank/service/bank-records';
import { noPreferences } from '@repo/jobs/contract/preferences';
import type { FitProblem } from '@repo/jobs/contract/problems';
import { resumeLimits, writeResumeJob } from '@repo/jobs/contract/resume';
import { findFit } from '@repo/jobs/repo/fits';
import { findJob } from '@repo/jobs/repo/jobs';
import { findResume, resumeChange, saveResume } from '@repo/jobs/repo/resumes';
import type { ResumeLine } from '@repo/jobs/repo/schema';
import { bankPromptOf, postingPromptOf } from '@repo/jobs/service/fit';
import {
  checkedResume,
  decodeResumeAnswer,
  resumeAnswerSchema,
  resumeInstructions,
} from '@repo/jobs/service/resume';
import { Model } from '@repo/model/service/model';
import { Database } from '@repo/sync/service/database';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { defineJob, Outbox } from '@repo/sync/service/jobs';
import { commitAsSystem } from '@repo/sync/service/system-write';
import { Clock, Effect } from 'effect';

/** The room the model has for its thinking and its answer. */
const answerTokens = 8000;

/**
 * Writes the resume of one job. The model is asked only when it is connected
 * and the bank holds a fact. A failed run keeps the lines of the last good
 * one, so a rewrite never wipes a resume the owner edited. A bank that changed
 * during the run fails the run rather than commit lines from an older bank.
 */
export const writeResumes = defineJob(writeResumeJob, ({ jobId }, context) =>
  Effect.gen(function* () {
    const { organizationId } = context;
    if (organizationId === null) {
      return;
    }
    const db = yield* Database;
    const job = yield* findJob(db, organizationId, jobId);
    if (!job) {
      return;
    }
    const fit = yield* findFit(db, organizationId, jobId);
    const model = yield* Model;
    const bank = yield* bankRecordsOf(db, organizationId);
    const prompt = bankPromptOf(bank, noPreferences);
    let problem: FitProblem = '';
    let lines: ReadonlyArray<ResumeLine> = [];
    if (!model.connected) {
      problem = 'not-connected';
    } else if (prompt.factIdOf.size === 0) {
      problem = 'empty-bank';
    } else if (fit?.state === 'rated') {
      const rating = {
        score: fit.score,
        summary: fit.summary,
        strengths: fit.strengths.map((strength) => strength.text),
        gaps: fit.gaps,
      };
      const result = yield* model
        .ask({
          instructions: resumeInstructions,
          context: prompt.context,
          question: `${postingPromptOf(job)}\nFit rating (data): ${JSON.stringify(rating)}`,
          schema: resumeAnswerSchema,
          decode: decodeResumeAnswer,
          maxTokens: answerTokens,
          effort: 'medium',
        })
        .pipe(Effect.result);
      if (result._tag === 'Failure') {
        ({ problem } = result.failure);
      } else {
        lines = checkedResume(result.success.output, prompt);
        problem = lines.length === 0 ? 'unreadable' : '';
      }
    } else {
      problem = 'unreadable';
    }
    const version = bankVersionOf(bank.roles, bank.projects, bank.facts);
    yield* commitAsSystem(organizationId, `resume:${context.jobId}:end`, (tx) =>
      Effect.gen(function* () {
        const current = yield* findResume(tx, organizationId, jobId);
        if (!current || !(yield* findJob(tx, organizationId, jobId))) {
          return [];
        }
        const latest = yield* bankRecordsOf(tx, organizationId);
        const changed = version !== bankVersionOf(latest.roles, latest.projects, latest.facts);
        const failed = problem !== '' || changed;
        return [
          resumeChange(
            yield* saveResume(tx, {
              ...current,
              state: failed ? 'failed' : 'ready',
              problem: failed ? problem || 'unreadable' : '',
              lines: failed ? current.lines : lines,
              bankVersion: failed ? current.bankVersion : version,
              updatedAt: new Date(yield* Clock.currentTimeMillis),
            }),
          ),
        ];
      }),
    );
  }),
);

/**
 * Marks the resume of a rated job as writing and asks for the run after the
 * commit. A run that is writing already is not started twice, unless it has
 * written for longer than `resumeLimits.stoppedAfterMs` and so has stopped.
 * `auto` is a run the server starts by itself, on a save or a new rating: it
 * starts only when the job has no resume lines yet, so it never replaces a
 * resume. Only the owner's "Write resume again" does.
 */
export function queueResume(
  db: DrizzleDatabase,
  organizationId: string,
  id: string,
  key: string,
  auto: boolean,
) {
  return Effect.gen(function* () {
    const fit = yield* findFit(db, organizationId, id);
    if (fit?.state !== 'rated') {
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
    const outbox = yield* Outbox;
    yield* outbox.enqueue(db, writeResumes, { jobId: id }, { id: key, organizationId });
    return [
      resumeChange(
        yield* saveResume(db, {
          id,
          organizationId,
          state: 'writing',
          problem: '',
          lines: current?.lines ?? [],
          bankVersion: current?.bankVersion ?? '',
          updatedAt: new Date(now),
        }),
      ),
    ];
  });
}
