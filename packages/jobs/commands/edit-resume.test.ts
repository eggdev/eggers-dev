import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { testActor } from '@repo/identity/testing/actor';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { deleteJobServer } from '@repo/jobs/commands/delete-job.server';
import { editResumeServer } from '@repo/jobs/commands/edit-resume.server';
import { findResume, saveResume } from '@repo/jobs/repo/resumes';
import type { ResumeRow } from '@repo/jobs/repo/schema';
import { JobsTest, fakeBoards } from '@repo/jobs/testing/jobs';
import { fakeModel } from '@repo/model/testing/model';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import { Database } from '@repo/sync/service/database';
import { EventLog } from '@repo/sync/service/event-log';
import { Effect } from 'effect';

const org = testActor.organizationId;
let stamp = 0;
const nextAt = () => new Date(Date.UTC(2026, 10, 30, 12, 0, stamp++)).toISOString();

/** Runs a command the way the sync server does: its server change inside a commit. */
function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog;
    yield* log.commit(org, `test:${stamp++}`, (tx) =>
      change.run(input, { db: tx, actor: testActor }),
    );
  });
}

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
    yield* saveResume(yield* Database, {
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
  return yield* findResume(yield* Database, org, 'j1');
});

test('an edit shortens one line and keeps the others, with normalized text and kept citations', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seed();
      yield* act(editResumeServer, {
        id: 'j1',
        index: 1,
        text: '  Wrote the   on-call guide ',
        at: nextAt(),
      });
      return yield* readResume;
    }).pipe(Effect.provide(JobsTest(fakeBoards(), fakeModel().layer))),
  );
  expect(result?.lines).toEqual([
    { part: 'Result', text: 'Cut the queue backlog by 40 percent.', factIds: ['f-backlog'] },
    { part: 'Action', text: 'Wrote the on-call guide', factIds: ['f-guide'] },
  ]);
});

test('an edit that invents, cuts into a sentence or names no line is refused, and nothing changes', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seed();
      const before = yield* readResume;
      const attempts = [
        { index: 0, text: 'CEO at Invented Corp' },
        { index: 0, text: 'queue backlog by 40 percent.' },
        { index: 0, text: 'Cut the queue backlog by 4' },
        { index: 0, text: 'It took one quarter.' },
        { index: 7, text: 'Wrote the on-call guide' },
      ];
      const outcomes = [];
      for (const attempt of attempts) {
        outcomes.push(
          yield* act(editResumeServer, { id: 'j1', ...attempt, at: nextAt() }).pipe(Effect.result),
        );
      }
      return { before, after: yield* readResume, outcomes };
    }).pipe(Effect.provide(JobsTest(fakeBoards(), fakeModel().layer))),
  );
  expect(result.outcomes.map((outcome) => outcome._tag)).toEqual([
    'Failure',
    'Failure',
    'Failure',
    'Success',
    'Failure',
  ]);
  expect(result.after?.lines[1]).toEqual(result.before?.lines[1]);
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
    }).pipe(Effect.provide(JobsTest(fakeBoards(), fakeModel().layer))),
  );
  expect(result.refused._tag).toBe('Failure');
  expect(result.removed).toBeUndefined();
});
