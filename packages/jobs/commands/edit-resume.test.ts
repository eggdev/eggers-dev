import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import * as Actor from '@repo/identity/testing/actor';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { deleteJobServer } from '@repo/jobs/commands/delete-job.server';
import { editResumeServer } from '@repo/jobs/commands/edit-resume.server';
import * as WriteResume from '@repo/jobs/jobs/write-resume';
import * as Resumes from '@repo/jobs/repo/resumes';
import type { ResumeRow } from '@repo/jobs/repo/rows-fits';
import * as Jobs from '@repo/jobs/testing/jobs';
import * as Model from '@repo/model/testing/model';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import * as JobRunner from '@repo/sync/runtime/job-runner.server';
import * as DatabaseModule from '@repo/sync/service/database';
import * as EventLogModule from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Effect, Result } from 'effect';

const org = Actor.testActor.organizationId;
let stamp = 0;
const nextAt = () => new Date(Date.UTC(2026, 10, 30, 12, 0, stamp++)).toISOString();

/** Runs a command the way the sync server does: its server change inside a commit. */
function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLogModule.EventLog;
    yield* log.commit(org, `test:${stamp++}`, (tx) =>
      change.run(input, { db: tx, actor: Actor.testActor }),
    );
  });
}

const runJobs = JobRunner.runDueJobs<JobServicesOf<[typeof WriteResume.writeResumes]>>([
  WriteResume.writeResumes,
]);

/** A project with two facts, a job, and a ready resume that quotes both facts. */
const seed = (state: ResumeRow['state'] = 'ready') =>
  Effect.gen(function* () {
    yield* act(addProjectServer, { id: 'p1', roleId: '', name: 'Payments queue', at: nextAt() });
    yield* act(addFactServer, {
      id: 'f-backlog',
      projectId: 'p1',
      text: 'Cut the queue backlog by 40 percent. It took one quarter.',
      at: nextAt(),
    });
    yield* act(addFactServer, {
      id: 'f-guide',
      projectId: 'p1',
      text: 'Wrote the on-call guide that new engineers use.',
      at: nextAt(),
    });
    yield* act(addJobServer, {
      id: 'j1',
      url: '',
      read: false,
      company: 'Brindlewood Maps',
      title: 'Platform Engineer',
      place: 'Oslo',
      posting: 'Run the platform.',
      at: nextAt(),
    });
    yield* Resumes.saveResume(yield* DatabaseModule.Database, {
      id: 'j1',
      organizationId: org,
      state,
      problem: '',
      lines: [
        { part: 'Result', text: 'Cut the queue backlog by 40 percent.', factIds: ['f-backlog'] },
        {
          part: 'Action',
          text: 'Wrote the on-call guide that new engineers use.',
          factIds: ['f-guide'],
        },
      ],
      bankVersion: '',
      updatedAt: new Date(nextAt()),
    });
  });

const readResume = Effect.gen(function* () {
  return yield* Resumes.findResume(yield* DatabaseModule.Database, org, 'j1');
});

test('a quote of a fact is saved at once, with normalized text, its quoted facts and the hash of its sources', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seed();
      yield* act(editResumeServer, {
        id: 'j1',
        index: 1,
        text: '  Wrote the   on-call guide that new engineers use ',
        factIds: ['f-backlog', 'f-guide'],
        at: nextAt(),
      });
      return yield* readResume;
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), Model.fakeModel().layer))),
  );
  expect(result?.lines[0]).toEqual({
    part: 'Result',
    text: 'Cut the queue backlog by 40 percent.',
    factIds: ['f-backlog'],
  });
  expect(result?.lines[1]).toMatchObject({
    part: 'Action',
    text: 'Wrote the on-call guide that new engineers use',
    factIds: ['f-guide'],
  });
  expect(result?.lines[1]?.basis).toMatch(/^[0-9a-z]+$/u);
  expect(result?.lines[1]?.checking).toBeUndefined();
});

test('an edit that adds a number or a name, or names no line, is refused with the reason, and nothing changes', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seed();
      const before = yield* readResume;
      const attempts = [
        { index: 0, text: 'CEO at Invented Corp' },
        { index: 0, text: 'Cut the queue backlog by 60 percent.' },
        { index: 0, text: 'Cut the queue backlog by 4' },
        { index: 0, text: 'Cut the backlog on Kubernetes' },
        { index: 0, text: '   ' },
        { index: 7, text: 'Wrote the on-call guide' },
        { index: 2, text: 'Wrote the on-call guide' },
        { index: 2, text: 'Wrote the guide', factIds: ['missing'] },
      ];
      const outcomes = [];
      for (const attempt of attempts) {
        outcomes.push(
          yield* act(editResumeServer, { id: 'j1', ...attempt, at: nextAt() }).pipe(Effect.result),
        );
      }
      return { before, after: yield* readResume, outcomes };
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), Model.fakeModel().layer))),
  );
  expect(result.outcomes.every((outcome) => Result.isFailure(outcome))).toBe(true);
  const reasons = result.outcomes.map((outcome) =>
    Result.isFailure(outcome) ? String((outcome.failure as { reason?: string }).reason) : '',
  );
  expect(reasons[0]).toContain('“CEO”');
  expect(reasons[1]).toContain('“60%”');
  expect(reasons[3]).toContain('“Kubernetes”');
  expect(result.after).toEqual(result.before);
});

test('a reworded edit waits for the model check, which keeps a supported line and turns a refused one into its fact', async () => {
  const model = Model.fakeModel();
  model.answer(
    { json: { checks: [{ line: 1, verdict: 'supported', phrase: '' }] } },
    { json: { checks: [{ line: 1, verdict: 'adds', phrase: 'every engineer' }] } },
  );
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seed();
      yield* act(editResumeServer, {
        id: 'j1',
        index: 0,
        text: 'Reduced the queue backlog 40% in one quarter',
        at: nextAt(),
      });
      const waiting = yield* readResume;
      yield* runJobs;
      const kept = yield* readResume;
      yield* act(editResumeServer, {
        id: 'j1',
        index: 1,
        text: 'Wrote the on-call guide that every engineer uses',
        at: nextAt(),
      });
      yield* runJobs;
      return { waiting, kept, refused: yield* readResume };
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );
  expect(result.waiting?.lines[0]).toMatchObject({
    text: 'Reduced the queue backlog 40% in one quarter',
    checking: true,
  });
  expect(result.kept?.lines[0]).toMatchObject({
    text: 'Reduced the queue backlog 40% in one quarter',
    factIds: ['f-backlog'],
  });
  expect(result.kept?.lines[0]?.checking).toBeFalsy();
  expect(result.kept?.lines[0]?.basis).toBeTruthy();
  expect(result.refused?.lines[1]).toMatchObject({
    text: 'Wrote the on-call guide that new engineers use.',
    factIds: ['f-guide'],
    refused: {
      text: 'Wrote the on-call guide that every engineer uses',
      reason: 'The facts behind this line do not say “every engineer”.',
    },
  });
  expect(String(model.requests[0]?.question)).toContain('Cut the queue backlog by 40 percent.');
});

test('with no model, a reworded edit is refused after the commit, and its fact takes its place', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seed();
      yield* act(editResumeServer, {
        id: 'j1',
        index: 1,
        text: 'Wrote an on-call guide for new engineers',
        at: nextAt(),
      });
      yield* runJobs.pipe(Effect.provide(Model.ModelNotConnected));
      return yield* readResume;
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), Model.fakeModel().layer))),
  );
  expect(result?.lines[1]).toMatchObject({
    text: 'Wrote the on-call guide that new engineers use.',
    refused: { text: 'Wrote an on-call guide for new engineers' },
  });
});

test('the owner adds a line from a fact at the index past the last line', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seed();
      yield* act(editResumeServer, {
        id: 'j1',
        index: 2,
        text: 'It took one quarter.',
        factIds: ['f-backlog'],
        at: nextAt(),
      });
      return yield* readResume;
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), Model.fakeModel().layer))),
  );
  expect(result?.lines).toHaveLength(3);
  expect(result?.lines[2]).toMatchObject({ text: 'It took one quarter.', factIds: ['f-backlog'] });
});

test('a resume that is writing cannot be edited, and deleting the job deletes the resume', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seed('writing');
      const refused = yield* act(editResumeServer, {
        id: 'j1',
        index: 1,
        text: 'Wrote the on-call guide',
        at: nextAt(),
      }).pipe(Effect.result);
      yield* act(deleteJobServer, { id: 'j1' });
      return { refused, removed: yield* readResume };
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), Model.fakeModel().layer))),
  );
  expect(result.refused._tag).toBe('Failure');
  expect(result.removed).toBeUndefined();
});
