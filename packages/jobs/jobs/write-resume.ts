import { bankVersionOf } from '@repo/bank/contract/tree';
import { bankRecordsOf } from '@repo/bank/service/bank-records';
import { noPreferences } from '@repo/jobs/contract/preferences';
import type { FitProblem } from '@repo/jobs/contract/problems';
import { writeResumeJob } from '@repo/jobs/contract/resume';
import { findFit } from '@repo/jobs/repo/fits';
import { findJob } from '@repo/jobs/repo/jobs';
import { findResume, resumeChange, saveResume } from '@repo/jobs/repo/resumes';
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

export const writeResumes = defineJob(writeResumeJob, ({ jobId }, context) =>
  Effect.gen(function* () {
    const { organizationId } = context;
    if (organizationId === null) {
      return;
    }
    const db = yield* Database;
    const job = yield* findJob(db, organizationId, jobId);
    const fit = yield* findFit(db, organizationId, jobId);
    if (!job || !fit || fit.score === 0) {
      return;
    }
    const model = yield* Model;
    const bank = yield* bankRecordsOf(db, organizationId);
    const prompt = bankPromptOf(bank, noPreferences);
    const result = yield* model
      .ask({
        instructions: resumeInstructions,
        context: prompt.context,
        question: `${postingPromptOf(job)}\nFit rating (data): ${JSON.stringify({ score: fit.score, summary: fit.summary, strengths: fit.strengths, gaps: fit.gaps })}`,
        schema: resumeAnswerSchema,
        decode: decodeResumeAnswer,
        maxTokens: 8000,
        effort: 'medium',
      })
      .pipe(Effect.result);
    const lines = result._tag === 'Success' ? checkedResume(result.success.output, prompt) : [];
    yield* commitAsSystem(organizationId, `resume:${context.jobId}:end`, (tx) =>
      Effect.gen(function* () {
        if (!(yield* findJob(tx, organizationId, jobId))) {
          return [];
        }
        const currentBank = yield* bankRecordsOf(tx, organizationId);
        const version = bankVersionOf(bank.roles, bank.projects, bank.facts);
        const changed =
          version !== bankVersionOf(currentBank.roles, currentBank.projects, currentBank.facts);
        let problem: FitProblem = '';
        if (result._tag === 'Failure') {
          ({ problem } = result.failure);
        } else if (changed || lines.length === 0) {
          problem = 'unreadable';
        }
        return [
          resumeChange(
            yield* saveResume(tx, {
              id: jobId,
              organizationId,
              state: problem ? 'failed' : 'ready',
              problem,
              lines: problem ? [] : lines,
              bankVersion: version,
              updatedAt: new Date(yield* Clock.currentTimeMillis),
            }),
          ),
        ];
      }),
    );
  }),
);

export function queueResume(db: DrizzleDatabase, organizationId: string, id: string, key: string) {
  return Effect.gen(function* () {
    const fit = yield* findFit(db, organizationId, id);
    if (fit?.state !== 'rated') {
      return [];
    }
    const current = yield* findResume(db, organizationId, id);
    if (current?.state === 'writing') {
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
          updatedAt: new Date(yield* Clock.currentTimeMillis),
        }),
      ),
    ];
  });
}
