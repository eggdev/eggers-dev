import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { deleteFactServer } from '@repo/bank/commands/delete-fact.server';
import { markPrivateServer } from '@repo/bank/commands/mark-private.server';
import { testActor } from '@repo/identity/testing/actor';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { deleteJobServer } from '@repo/jobs/commands/delete-job.server';
import { rateJobServer } from '@repo/jobs/commands/rate-job.server';
import { setStageServer } from '@repo/jobs/commands/set-stage.server';
import { writeResumeServer } from '@repo/jobs/commands/write-resume.server';
import { pullBoards } from '@repo/jobs/jobs/pull-boards';
import { checkModel, rateJobs, rateNewJobs } from '@repo/jobs/jobs/rate-job';
import { readPosting } from '@repo/jobs/jobs/read-posting';
import { writeResumes } from '@repo/jobs/jobs/write-resume';
import { findResume, saveResume } from '@repo/jobs/repo/resumes';
import { JobsTest, fakeBoards } from '@repo/jobs/testing/jobs';
import { fakeModel, ModelNotConnected } from '@repo/model/testing/model';
import { editProfileServer } from '@repo/profile/commands/edit-profile.server';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import { runDueJobs } from '@repo/sync/runtime/job-runner.server';
import { Database } from '@repo/sync/service/database';
import { EventLog } from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Effect } from 'effect';

const org = testActor.organizationId;
let stamp = 0;
const nextAt = () => new Date(Date.UTC(2026, 10, 21, 12, 0, stamp++)).toISOString();

/** Runs a command the way the sync server does: its server change inside a commit. */
function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog;
    yield* log.commit(org, `test:${stamp++}`, (tx) =>
      change.run(input, { db: tx, actor: testActor }),
    );
  });
}

const jobs = [pullBoards, readPosting, rateJobs, rateNewJobs, checkModel, writeResumes];
const runJobs = runDueJobs<JobServicesOf<typeof jobs>>(jobs);

/**
 * An invented bank: one role, one project and three facts. In the prompt
 * they are F1, F2 and F3, in the order they were added. F3 is private.
 */
const seedBank = Effect.gen(function* () {
  yield* act(addRoleServer, {
    id: 'r1',
    employer: 'Quillfeather Systems',
    title: 'Platform Engineer',
    start: '2021-01',
    at: nextAt(),
  });
  yield* act(addProjectServer, { id: 'p1', roleId: 'r1', name: 'Payments queue', at: nextAt() });
  yield* act(addFactServer, {
    id: 'f-backlog',
    projectId: 'p1',
    text: 'Cut the queue backlog by 40 percent in one quarter.',
    at: nextAt(),
  });
  yield* act(addFactServer, {
    id: 'f-guide',
    projectId: 'p1',
    text: 'Wrote the on-call guide that new engineers use.',
    at: nextAt(),
  });
  yield* act(addFactServer, {
    id: 'f-reviews',
    projectId: 'p1',
    text: 'Led incident reviews for a team of 8.',
    at: nextAt(),
  });
  yield* act(markPrivateServer, { record: 'fact', id: 'f-reviews', private: true, at: nextAt() });
});

/** A typed job with posting text, added by hand. */
const addTypedJob = (id: string, posting = 'Run the platform. Know Go.') =>
  act(addJobServer, {
    id,
    url: '',
    read: false,
    company: 'Brindlewood Maps',
    title: 'Platform Engineer',
    place: 'Oslo',
    posting,
    at: nextAt(),
  });

const readResume = Effect.gen(function* () {
  return yield* findResume(yield* Database, org, 'j1');
});
const rating = {
  json: {
    score: 7,
    recommendation: 'Apply',
    summary: 'Queue work fits.',
    strengths: [{ text: 'Has cut a queue backlog', facts: ['F1'] }],
    gaps: [],
  },
};
const answer = {
  json: {
    summary: [
      { text: 'Platform engineer who keeps queues fast', facts: [] },
      { text: 'Platform engineer with 12 years of queue work', facts: ['F1'] },
      { text: 'Handled 80% of all queue work', facts: ['F1'] },
    ],
    lines: [
      {
        part: 'Result',
        text: 'Cut the queue backlog by 40 percent in one quarter.',
        facts: ['F1'],
      },
      { part: 'Action', text: 'Wrote the on-call guide that every new hire reads', facts: ['F2'] },
      { part: 'Result', text: 'Cut the queue backlog by 60% in one quarter', facts: ['F1'] },
      { part: 'Action', text: 'Wrote an on-call guide for new engineers', facts: ['F2'] },
      { part: 'Context', text: 'CEO at Invented Corp', facts: ['F999'] },
      { part: 'Learning', text: 'Learned to write guides.', facts: ['F2'] },
    ],
  },
};
/** The model's check of the three reworded lines that pass the rules, in their order. */
const checks = {
  json: {
    checks: [
      { line: 1, verdict: 'supported', phrase: '' },
      { line: 2, verdict: 'adds', phrase: 'every new hire' },
      { line: 3, verdict: 'supported', phrase: '' },
    ],
  },
};
const seedProfile = Effect.gen(function* () {
  yield* act(editProfileServer, {
    headline: 'Platform engineer',
    pitch: 'I keep queues fast. I write guides.',
    at: nextAt(),
  });
});

test('saving a rated job writes a checked resume: rewording stays, an added claim falls back to its fact, and the refusal is kept', async () => {
  const model = fakeModel();
  model.answer(rating, answer, checks);
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      yield* seedProfile;
      yield* addTypedJob('j1');
      yield* runJobs;
      yield* act(setStageServer, { id: 'j1', stage: 'Saved', at: nextAt() });
      const waiting = yield* readResume;
      yield* runJobs;
      const ready = yield* readResume;
      yield* act(deleteJobServer, { id: 'j1' });
      return { waiting, ready, removed: yield* readResume };
    }).pipe(Effect.provide(JobsTest(fakeBoards(), model.layer))),
  );
  expect(result.waiting?.state).toBe('writing');
  expect(result.ready?.state).toBe('ready');
  const lines = (result.ready?.lines ?? []).map(({ basis, ...line }) => {
    expect(basis).toBeTruthy();
    return line;
  });
  expect(lines).toEqual([
    { part: 'Summary', text: 'Platform engineer who keeps queues fast', factIds: [] },
    {
      part: 'Summary',
      text: 'Platform engineer',
      factIds: [],
      refused: {
        text: 'Platform engineer with 12 years of queue work',
        reason: '“12” is not in the facts behind this line.',
      },
    },
    {
      part: 'Summary',
      text: 'I keep queues fast.',
      factIds: [],
      refused: {
        text: 'Handled 80% of all queue work',
        reason: '“80%” is not in the facts behind this line.',
      },
    },
    {
      part: 'Result',
      text: 'Cut the queue backlog by 40 percent in one quarter.',
      factIds: ['f-backlog'],
      refused: {
        text: 'Cut the queue backlog by 60% in one quarter',
        reason: '“60%” is not in the facts behind this line.',
      },
    },
    {
      part: 'Action',
      text: 'Wrote the on-call guide that new engineers use.',
      factIds: ['f-guide'],
      refused: {
        text: 'Wrote the on-call guide that every new hire reads',
        reason: 'The facts behind this line do not say “every new hire”.',
      },
    },
    { part: 'Action', text: 'Wrote an on-call guide for new engineers', factIds: ['f-guide'] },
  ]);
  expect(result.removed).toBeUndefined();
  expect(model.requests).toHaveLength(3);
  const check = String(model.requests[2]?.question);
  expect(check).toContain('Line 1: Platform engineer who keeps queues fast');
  expect(check).toContain('I keep queues fast. I write guides.');
  expect(check).not.toContain('Brindlewood');
});

test('a model check that fails refuses each reworded line, and the facts as written take their place', async () => {
  const model = fakeModel();
  model.answer(rating, answer, { problem: 'busy' });
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      yield* seedProfile;
      yield* addTypedJob('j1');
      yield* runJobs;
      yield* act(writeResumeServer, { id: 'j1', at: nextAt() });
      yield* runJobs;
      return yield* readResume;
    }).pipe(Effect.provide(JobsTest(fakeBoards(), model.layer))),
  );
  expect(result?.state).toBe('ready');
  const reasons = result?.lines.map((line) => line.refused?.reason ?? '') ?? [];
  expect(
    reasons.filter((reason) => reason === 'The studio could not check this line.'),
  ).toHaveLength(2);
  expect(result?.lines.every((line) => !line.text.includes('every new hire'))).toBe(true);
});

test('a refused summary with no profile sentence is dropped even when it cites a valid bullet', async () => {
  const model = fakeModel();
  model.answer(
    rating,
    {
      json: {
        summary: [{ text: 'Cut the backlog across every service', facts: ['F1'] }],
        lines: [answer.json.lines[0]],
      },
    },
    { json: { checks: [{ line: 1, verdict: 'adds', phrase: 'across every service' }] } },
  );
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      yield* addTypedJob('j1');
      yield* runJobs;
      yield* act(writeResumeServer, { id: 'j1', at: nextAt() });
      yield* runJobs;
      return yield* readResume;
    }).pipe(Effect.provide(JobsTest(fakeBoards(), model.layer))),
  );
  expect(result?.state).toBe('ready');
  expect(result?.lines.map(({ basis: _basis, ...line }) => line)).toEqual([
    { part: 'Result', text: answer.json.lines[0]?.text, factIds: ['f-backlog'] },
  ]);
  expect(String(model.requests[2]?.question)).toContain('Cut the backlog across every service');
});

test('a resume is refused before a rating exists', async () => {
  const model = fakeModel();
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      yield* addTypedJob('j1');
      return yield* act(writeResumeServer, { id: 'j1', at: nextAt() }).pipe(Effect.result);
    }).pipe(Effect.provide(JobsTest(fakeBoards(), model.layer))),
  );
  expect(result._tag).toBe('Failure');
  expect(model.requests).toHaveLength(0);
});

test('a model failure is retained as a resume failure, never a fabricated result', async () => {
  const model = fakeModel();
  model.answer(rating, { problem: 'refused' });
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      yield* addTypedJob('j1');
      yield* runJobs;
      yield* act(setStageServer, { id: 'j1', stage: 'Saved', at: nextAt() });
      yield* runJobs;
      return yield* readResume;
    }).pipe(Effect.provide(JobsTest(fakeBoards(), model.layer))),
  );
  expect(result).toMatchObject({ state: 'failed', problem: 'refused', lines: [] });
});

test('the resume prompt holds the strengths as text, with no fact IDs of the bank', async () => {
  const model = fakeModel();
  model.answer(rating, answer);
  await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      yield* addTypedJob('j1');
      yield* runJobs;
      yield* act(writeResumeServer, { id: 'j1', at: nextAt() });
      yield* runJobs;
    }).pipe(Effect.provide(JobsTest(fakeBoards(), model.layer))),
  );
  const question = String(model.requests[1]?.question);
  expect(question).toContain('Has cut a queue backlog');
  expect(question).not.toContain('f-backlog');
});

test('an empty bank fails the resume without asking the model', async () => {
  const model = fakeModel();
  model.answer(rating);
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      yield* addTypedJob('j1');
      yield* runJobs;
      for (const id of ['f-backlog', 'f-guide', 'f-reviews']) {
        yield* act(deleteFactServer, { id });
      }
      yield* act(writeResumeServer, { id: 'j1', at: nextAt() });
      yield* runJobs;
      return yield* readResume;
    }).pipe(Effect.provide(JobsTest(fakeBoards(), model.layer))),
  );
  expect(result).toMatchObject({ state: 'failed', problem: 'empty-bank', lines: [] });
  expect(model.requests).toHaveLength(1);
});

test('a failed rewrite keeps the last lines, and saves or new ratings never replace them', async () => {
  const model = fakeModel();
  model.answer(rating, answer, checks, { problem: 'busy' }, rating);
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      yield* addTypedJob('j1');
      yield* runJobs;
      yield* act(setStageServer, { id: 'j1', stage: 'Saved', at: nextAt() });
      yield* runJobs;
      const ready = yield* readResume;
      yield* act(writeResumeServer, { id: 'j1', at: nextAt() });
      yield* runJobs;
      const failed = yield* readResume;
      yield* act(rateJobServer, { id: 'j1', at: nextAt() });
      yield* runJobs;
      yield* act(setStageServer, { id: 'j1', stage: 'Applied', at: nextAt() });
      yield* act(setStageServer, { id: 'j1', stage: 'Saved', at: nextAt() });
      yield* runJobs;
      return { ready, failed, after: yield* readResume };
    }).pipe(Effect.provide(JobsTest(fakeBoards(), model.layer))),
  );
  expect(result.failed).toMatchObject({ state: 'failed', problem: 'busy' });
  expect(result.failed?.lines).toEqual(result.ready?.lines ?? []);
  expect(result.after).toEqual(result.failed);
  expect(model.requests).toHaveLength(5);
});

test('a run that stays writing past five minutes counts as stopped, and may start again', async () => {
  const model = fakeModel();
  model.answer(rating);
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      yield* addTypedJob('j1');
      yield* runJobs;
      yield* act(writeResumeServer, { id: 'j1', at: nextAt() });
      const first = yield* readResume;
      yield* act(writeResumeServer, { id: 'j1', at: nextAt() });
      const repeated = yield* readResume;
      if (first) {
        const db = yield* Database;
        yield* saveResume(db, { ...first, updatedAt: new Date(Date.now() - 6 * 60 * 1000) });
      }
      yield* act(writeResumeServer, { id: 'j1', at: nextAt() });
      return { first, repeated, restarted: yield* readResume };
    }).pipe(Effect.provide(JobsTest(fakeBoards(), model.layer))),
  );
  expect(result.repeated?.updatedAt).toEqual(result.first?.updatedAt);
  expect(result.restarted?.state).toBe('writing');
  expect(result.restarted?.updatedAt.getTime()).toBeGreaterThan(Date.now() - 60 * 1000);
});

test('an existing rated job with no model key gets a disconnected resume state', async () => {
  const model = fakeModel();
  model.answer(rating);
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      yield* addTypedJob('j1');
      yield* runJobs;
      yield* act(writeResumeServer, { id: 'j1', at: nextAt() });
      yield* runJobs.pipe(Effect.provide(ModelNotConnected));
      return yield* readResume;
    }).pipe(Effect.provide(JobsTest(fakeBoards(), model.layer))),
  );
  expect(result).toMatchObject({ state: 'failed', problem: 'not-connected', lines: [] });
});
