import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { deleteFactServer } from '@repo/bank/commands/delete-fact.server';
import { markPrivateServer } from '@repo/bank/commands/mark-private.server';
import * as Actor from '@repo/identity/testing/actor';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { deleteJobServer } from '@repo/jobs/commands/delete-job.server';
import { rateJobServer } from '@repo/jobs/commands/rate-job.server';
import { setStageServer } from '@repo/jobs/commands/set-stage.server';
import { writeResumeServer } from '@repo/jobs/commands/write-resume.server';
import * as PullBoards from '@repo/jobs/jobs/pull-boards';
import * as RateJob from '@repo/jobs/jobs/rate-job';
import { readPosting } from '@repo/jobs/jobs/read-posting';
import * as WriteResume from '@repo/jobs/jobs/write-resume';
import * as Resumes from '@repo/jobs/repo/resumes';
import * as Jobs from '@repo/jobs/testing/jobs';
import * as Model from '@repo/model/testing/model';
import { editProfileServer } from '@repo/profile/commands/edit-profile.server';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import * as JobRunner from '@repo/sync/runtime/job-runner.server';
import * as SyncDb from '@repo/sync/service/database';
import * as EventLogModule from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Effect } from 'effect';

const org = Actor.testActor.organizationId;
let stamp = 0;
const nextAt = () => new Date(Date.UTC(2026, 10, 21, 12, 0, stamp++)).toISOString();

/** Runs a command the way the sync server does: its server change inside a commit. */
function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLogModule.EventLog;
    yield* log.commit(org, `test:${stamp++}`, (tx) =>
      change.run(input, { db: tx, actor: Actor.testActor }),
    );
  });
}

const jobs = [
  PullBoards.pullBoards,
  readPosting,
  RateJob.rateJobs,
  RateJob.rateNewJobs,
  RateJob.checkModel,
  WriteResume.writeResumes,
];
const runJobs = JobRunner.runDueJobs<JobServicesOf<typeof jobs>>(jobs);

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
  return yield* Resumes.findResume(yield* SyncDb.Database, org, 'j1');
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
const slot = (slotId: string, part: string, text: string) => ({ slotId, part, text });
const slots = (...items: ReturnType<typeof slot>[]) => ({ json: { slots: items } });
/** The bullets the writer may give: the three slots are F3 (the highest), F1 and F2, in that order. */
const quotes = slots(
  slot('S1', 'Action', 'Led incident reviews for a team of 8.'),
  slot('S2', 'Result', 'Cut the queue backlog by 40 percent in one quarter.'),
  slot('S3', 'Action', 'Wrote the on-call guide that new engineers use.'),
);
const answer = slots(
  slot('S1', 'Action', 'Led incident reviews for a team of 8'),
  slot('S2', 'Result', 'Cut the queue backlog by 60% in one quarter'),
  slot('S3', 'Action', 'Wrote the on-call guide that every new hire reads'),
  slot('S9', 'Context', 'CEO at Invented Corp'),
);
const refusal = (text: string, amount: string) => ({
  text,
  reason: `“${amount}” is not in the facts behind this line.`,
});
const adds = (phrase: string) => ({ json: { checks: [{ line: 1, verdict: 'adds', phrase }] } });
const supported = { json: { checks: [{ line: 1, verdict: 'supported', phrase: '' }] } };
const noSummary = { json: { summary: [] } };
const seedProfile = Effect.gen(function* () {
  yield* act(editProfileServer, {
    headline: 'Platform engineer',
    pitch: 'I keep queues fast. I write guides.',
    at: nextAt(),
  });
});
/** Rates a typed job, then writes its resume with "Write resume", and reads it. */
const writeRated = (model: ReturnType<typeof Model.fakeModel>, profile = true) =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      if (profile) {
        yield* seedProfile;
      }
      yield* addTypedJob('j1');
      yield* runJobs;
      yield* act(writeResumeServer, { id: 'j1', at: nextAt() });
      yield* runJobs;
      return yield* readResume;
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );

test('saving a rated job writes a checked resume: a refused slot is written once more, a slot refused twice falls back to its fact with the refusal, and the summary comes last', async () => {
  const model = Model.fakeModel();
  model.answer(
    rating,
    answer,
    { json: { checks: [{ line: 1, verdict: 'adds', phrase: 'every new hire' }] } },
    // The rewrite: S2 adds a number again, S3 now holds to its fact.
    slots(
      slot('S2', 'Result', 'Cut the queue backlog by 60% in two quarters'),
      slot('S3', 'Action', 'Wrote an on-call guide for new engineers'),
    ),
    supported,
    {
      json: {
        summary: [
          { text: 'Platform engineer who keeps queues fast', bullets: [] },
          { text: 'Platform engineer with 12 years of queue work', bullets: ['B2'] },
        ],
      },
    },
    supported,
    { json: { summary: [{ text: 'Handled 80% of all queue work', bullets: ['B2'] }] } },
  );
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
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );
  expect(result.waiting?.state).toBe('writing');
  expect(result.ready?.state).toBe('ready');
  const lines = result.ready?.lines ?? [];
  expect(lines.every((line) => Boolean(line.basis))).toBe(true);
  expect(lines.map((line) => [line.part, line.text, line.factIds, line.refused])).toEqual([
    ['Summary', 'Platform engineer who keeps queues fast', [], undefined],
    ['Summary', 'Platform engineer', [], refusal('Handled 80% of all queue work', '80%')],
    ['Action', 'Led incident reviews for a team of 8', ['f-reviews'], undefined],
    [
      'Result',
      'Cut the queue backlog by 40 percent in one quarter.',
      ['f-backlog'],
      refusal('Cut the queue backlog by 60% in two quarters', '60%'),
    ],
    ['Action', 'Wrote an on-call guide for new engineers', ['f-guide'], undefined],
  ]);
  expect(result.removed).toBeUndefined();
  expect(model.requests).toHaveLength(8);
  const rewrite = String(model.requests[3]?.question);
  expect(rewrite).toContain(
    'Refused once: "Cut the queue backlog by 60% in one quarter". Why: “60%”',
  );
  expect(rewrite).toContain('Why: The facts behind this line do not say “every new hire”.');
  expect(rewrite).not.toContain('Slot S1');
  const check = String(model.requests[6]?.question);
  expect(check).toContain('Line 1: Platform engineer who keeps queues fast');
  expect(check).toContain('I keep queues fast. I write guides.');
  expect(check).not.toContain('Brindlewood');
});

test('a model check that fails refuses each reworded line, and the facts as written take their place with no rewrite', async () => {
  const model = Model.fakeModel();
  model.answer(
    rating,
    slots(
      quotes.json.slots[0] ?? slot('S1', 'Action', ''),
      slot('S2', 'Result', 'Cut the payments queue backlog by 40 percent'),
      slot('S3', 'Action', 'Wrote the on-call guide every new hire reads'),
    ),
    { problem: 'busy' },
    noSummary,
  );
  const result = await writeRated(model);
  expect(result?.state).toBe('ready');
  expect(result?.lines.map((line) => [line.text, line.refused?.reason ?? ''])).toEqual([
    ['Led incident reviews for a team of 8.', ''],
    [
      'Cut the queue backlog by 40 percent in one quarter.',
      'The studio could not check this line.',
    ],
    ['Wrote the on-call guide that new engineers use.', 'The studio could not check this line.'],
  ]);
  expect(model.requests).toHaveLength(4);
});

test('a refused summary with no profile sentence is dropped after one rewrite, even when it cites a valid bullet', async () => {
  const model = Model.fakeModel();
  model.answer(
    rating,
    quotes,
    { json: { summary: [{ text: 'Cut the backlog across every service', bullets: ['B2'] }] } },
    adds('across every service'),
    { json: { summary: [{ text: 'Cut the backlog across all services', bullets: ['B2'] }] } },
    adds('across all services'),
  );
  const result = await writeRated(model, false);
  expect(result?.state).toBe('ready');
  expect(result?.lines.map((line) => [line.part, line.text, line.refused])).toEqual(
    quotes.json.slots.map((each) => [each.part, each.text, undefined]),
  );
  expect(String(model.requests[3]?.question)).toContain('Cut the backlog across every service');
  expect(String(model.requests[4]?.question)).toContain(
    'Why: The facts behind this line do not say “across every service”.',
  );
});

test('a resume is refused before a rating exists', async () => {
  const model = Model.fakeModel();
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      yield* addTypedJob('j1');
      return yield* act(writeResumeServer, { id: 'j1', at: nextAt() }).pipe(Effect.result);
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );
  expect(result._tag).toBe('Failure');
  expect(model.requests).toHaveLength(0);
});

test('a model failure is retained as a resume failure, never a fabricated result', async () => {
  const model = Model.fakeModel();
  model.answer(rating, { problem: 'refused' });
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      yield* addTypedJob('j1');
      yield* runJobs;
      yield* act(setStageServer, { id: 'j1', stage: 'Saved', at: nextAt() });
      yield* runJobs;
      return yield* readResume;
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );
  expect(result).toMatchObject({ state: 'failed', problem: 'refused', lines: [] });
});

test('each writer call holds only its slots, with no fact IDs of the bank, and the summary reads the strengths as text', async () => {
  const model = Model.fakeModel();
  model.answer(rating, quotes, noSummary);
  await writeRated(model, false);
  const question = String(model.requests[1]?.question);
  expect(model.requests[1]?.context).toBe('');
  expect(question).toContain(
    'Slot S2\nRole: Platform Engineer, Quillfeather Systems, Jan 2021 – Present',
  );
  expect(question).toContain('- [1] Cut the queue backlog by 40 percent in one quarter.');
  expect(question).not.toContain('f-backlog');
  expect(question).not.toContain('Run the platform');
  const summary = String(model.requests[2]?.question);
  expect(summary).toContain('Has cut a queue backlog');
  expect(summary).toContain('B2: Cut the queue backlog by 40 percent in one quarter.');
  expect(summary).toContain('Earliest job start: Jan 2021');
  expect(summary).not.toContain('f-backlog');
});

test('an empty bank fails the resume without asking the model', async () => {
  const model = Model.fakeModel();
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
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );
  expect(result).toMatchObject({ state: 'failed', problem: 'empty-bank', lines: [] });
  expect(model.requests).toHaveLength(1);
});

test('a failed rewrite keeps the last lines, and saves or new ratings never replace them', async () => {
  const model = Model.fakeModel();
  model.answer(rating, quotes, noSummary, { problem: 'busy' }, rating);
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
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );
  if (!result.ready || !result.failed || !result.after) {
    throw new Error('Expected each resume revision to be stored.');
  }
  expect(result.failed).toMatchObject({ state: 'failed', problem: 'busy' });
  expect(result.failed.lines).toEqual(result.ready.lines);
  const { snapshots, updatedAt: _u, ...rest } = result.after;
  expect(result.failed).toEqual({
    ...rest,
    updatedAt: result.failed.updatedAt,
    snapshots: result.ready.snapshots,
  });
  expect(snapshots).toMatchObject([{ reason: 'applied', lines: result.failed?.lines ?? [] }]);
  expect(model.requests).toHaveLength(5);
});

test('a run that stays writing past five minutes counts as stopped, and may start again', async () => {
  const model = Model.fakeModel();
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
        const stale = new Date(Date.now() - 6 * 60 * 1000);
        yield* Resumes.saveResume(yield* SyncDb.Database, { ...first, updatedAt: stale });
      }
      yield* act(writeResumeServer, { id: 'j1', at: nextAt() });
      return { first, repeated, restarted: yield* readResume };
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );
  expect(result.repeated?.updatedAt).toEqual(result.first?.updatedAt);
  expect(result.restarted?.state).toBe('writing');
  expect(result.restarted?.updatedAt.getTime()).toBeGreaterThan(Date.now() - 60 * 1000);
});

test('an existing rated job with no model key gets a disconnected resume state', async () => {
  const model = Model.fakeModel();
  model.answer(rating);
  const res = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      yield* addTypedJob('j1');
      yield* runJobs;
      yield* act(writeResumeServer, { id: 'j1', at: nextAt() });
      yield* runJobs.pipe(Effect.provide(Model.ModelNotConnected));
      return yield* readResume;
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );
  expect(res).toMatchObject({ state: 'failed', problem: 'not-connected', lines: [] });
});
