import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import * as Actor from '@repo/identity/testing/actor';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { writeResumeServer } from '@repo/jobs/commands/write-resume.server';
import * as RateJob from '@repo/jobs/jobs/rate-job';
import { readPosting } from '@repo/jobs/jobs/read-posting';
import * as WriteResume from '@repo/jobs/jobs/write-resume';
import * as Resumes from '@repo/jobs/repo/resumes';
import * as ResumeSlots from '@repo/jobs/service/resume-slots';
import * as Jobs from '@repo/jobs/testing/jobs';
import * as Model from '@repo/model/testing/model';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import * as JobRunnerServer from '@repo/sync/runtime/job-runner.server';
import * as Database2 from '@repo/sync/service/database';
import * as EventLog2 from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Effect } from 'effect';

/*
 * The writer's calls run in parallel, one for each group of slots: a role
 * with three slots gets a call of its own, a smaller role shares one. A call
 * that fails leaves its slots as their facts, as written, and the other
 * calls' lines stand.
 */

const org = Actor.testActor.organizationId;
let stamp = 0;
const nextAt = () => new Date(Date.UTC(2026, 11, 9, 12, 0, stamp++)).toISOString();

function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog2.EventLog;
    yield* log.commit(org, `test:${stamp++}`, (tx) =>
      change.run({ at: nextAt(), ...input }, { db: tx, actor: Actor.testActor }),
    );
  });
}

const jobs = [
  readPosting,
  RateJob.rateJobs,
  RateJob.rateNewJobs,
  RateJob.checkModel,
  WriteResume.writeResumes,
];
const runJobs = JobRunnerServer.runDueJobs<JobServicesOf<typeof jobs>>(jobs);

/** A current role of three unrelated facts, and an older one of one fact. */
const facts = [
  ['f-a1', 'p-now', 'Cut the queue backlog by 40 percent in one quarter.'],
  ['f-a2', 'p-now', 'Wrote the on-call guide that new engineers use.'],
  ['f-a3', 'p-now', 'Moved billing exports onto nightly snapshots.'],
  ['f-b1', 'p-old', 'Built the route planner for delivery drivers.'],
] as const;
const seed = Effect.gen(function* () {
  yield* act(addRoleServer, {
    id: 'r-now',
    employer: 'Quillfeather Systems',
    title: 'Platform Engineer',
    start: '2021-01',
  });
  yield* act(addRoleServer, {
    id: 'r-old',
    employer: 'Brindlewood Maps',
    title: 'Engineer',
    start: '2018-01',
    end: '2019-06',
  });
  yield* act(addProjectServer, { id: 'p-now', roleId: 'r-now', name: 'Payments queue' });
  yield* act(addProjectServer, { id: 'p-old', roleId: 'r-old', name: 'Routing' });
  for (const [id, projectId, text] of facts) {
    yield* act(addFactServer, { id, projectId, text });
  }
  yield* act(addJobServer, {
    id: 'j1',
    url: '',
    read: false,
    company: 'Fernwick Maps',
    title: 'Platform Engineer',
    place: 'Oslo',
    posting: 'Run the platform.',
  });
});

const rating = {
  json: { score: 7, recommendation: 'Apply', summary: 'Queue work fits.', strengths: [], gaps: [] },
};

test('each group of slots gets its own call at once; a failed call keeps its slots as their facts, and the other lines stand', async () => {
  const model = Model.fakeModel();
  model.answer(
    rating,
    { problem: 'busy' },
    {
      json: {
        slots: [
          { slotId: 'S4', part: 'Action', text: 'Built the route planner for delivery drivers' },
        ],
      },
    },
    { json: { summary: [] } },
  );
  const resume = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seed;
      yield* runJobs;
      yield* act(writeResumeServer, { id: 'j1' });
      yield* runJobs;
      return yield* Resumes.findResume(yield* Database2.Database, org, 'j1');
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );
  const [current, older] = [
    String(model.requests[1]?.question),
    String(model.requests[2]?.question),
  ];
  expect(['S1', 'S2', 'S3'].every((id) => current.includes(`Slot ${id}\n`))).toBe(true);
  expect(current).not.toContain('Slot S4');
  expect(older).toContain('Slot S4\nRole: Engineer, Brindlewood Maps, Jan 2018 – Jun 2019');
  expect(older).not.toContain('Slot S1');
  // Each call is a few kilobytes, never the whole bank.
  expect(current.length + older.length).toBeLessThan(4000);
  // No rewrite for a failed call, and no check of a line that quotes its fact.
  expect(model.requests).toHaveLength(4);
  expect(resume?.state).toBe('ready');
  expect(resume?.lines.map((line) => [line.text, line.factIds, line.refused])).toEqual([
    [facts[0][2], ['f-a1'], undefined],
    [facts[1][2], ['f-a2'], undefined],
    [facts[2][2], ['f-a3'], undefined],
    ['Built the route planner for delivery drivers', ['f-b1'], undefined],
  ]);
});

test('slot and summary schemas omit maxItems so Claude structured outputs accept them', () => {
  expect(JSON.stringify(ResumeSlots.slotAnswerSchema(['S1', 'S2']))).not.toContain('"maxItems"');
  expect(JSON.stringify(ResumeSlots.summaryAnswerSchema)).not.toContain('"maxItems"');
});

test('a multi-fact slot that quotes only one fact narrows its citations so uncovered backed points still get added', async () => {
  const model = Model.fakeModel();
  model.answer(
    {
      json: {
        score: 8,
        recommendation: 'Apply',
        summary: 'Queue work fits.',
        strengths: [],
        gaps: [],
        qualifications: [
          {
            kind: 'required',
            text: 'Cut queue backlogs',
            status: 'found',
            facts: ['F1'],
          },
          {
            kind: 'required',
            text: 'Build retry workers',
            status: 'found',
            facts: ['F2'],
          },
        ],
      },
    },
    // Both facts cluster into S1 (same project, overlapping queue words); writer quotes only the backlog fact.
    {
      json: {
        slots: [
          {
            slotId: 'S1',
            part: 'Result',
            text: 'Cut the payments queue backlog by 40 percent.',
          },
        ],
      },
    },
    { json: { summary: [] } },
  );
  const resume = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addRoleServer, {
        id: 'r1',
        employer: 'Quillfeather Systems',
        title: 'Platform Engineer',
        start: '2021-01',
      });
      yield* act(addProjectServer, { id: 'p1', roleId: 'r1', name: 'Payments queue' });
      yield* act(addFactServer, {
        id: 'f-backlog',
        projectId: 'p1',
        text: 'Cut the payments queue backlog by 40 percent.',
      });
      yield* act(addFactServer, {
        id: 'f-retry',
        projectId: 'p1',
        text: 'Built the payments queue retry worker for outages.',
      });
      yield* act(addJobServer, {
        id: 'j2',
        url: '',
        read: false,
        company: 'Fernwick Maps',
        title: 'Platform Engineer',
        place: 'Oslo',
        posting: 'Cut queue backlogs and build retry workers.',
      });
      yield* runJobs;
      yield* act(writeResumeServer, { id: 'j2' });
      yield* runJobs;
      return yield* Resumes.findResume(yield* Database2.Database, org, 'j2');
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );
  expect(resume?.state).toBe('ready');
  // The quoted bullet cites only f-backlog, so coveredLines adds f-retry to cover "Build retry workers".
  expect(resume?.lines.map((line) => [line.text, line.factIds])).toEqual([
    ['Cut the payments queue backlog by 40 percent.', ['f-backlog']],
    ['Built the payments queue retry worker for outages.', ['f-retry']],
  ]);
});

test('a paraphrased multi-fact slot never credits an unmentioned fact, and a twice-refused slot falls back to its highest-ranked fact', async () => {
  // Part A: paraphrase of shared words narrows to one fact so coveredLines adds the unmentioned point.
  const modelA = Model.fakeModel();
  modelA.answer(
    {
      json: {
        score: 8,
        recommendation: 'Apply',
        summary: 'Queue and mentoring fit.',
        strengths: [],
        gaps: [],
        qualifications: [
          { kind: 'required', text: 'Build payment queues', status: 'found', facts: ['F1'] },
          { kind: 'required', text: 'Document queue services', status: 'found', facts: ['F2'] },
        ],
      },
    },
    {
      json: {
        slots: [
          { slotId: 'S1', part: 'Action', text: 'Built the payments queue service for refunds' },
        ],
      },
    },
    { json: { checks: [{ line: 1, verdict: 'supported', phrase: '' }] } },
    { json: { summary: [] } },
  );
  const resumeA = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addRoleServer, {
        id: 'r1',
        employer: 'Quillfeather Systems',
        title: 'Platform Engineer',
        start: '2021-01',
      });
      yield* act(addProjectServer, { id: 'p1', roleId: 'r1', name: 'Payments queue' });
      yield* act(addFactServer, {
        id: 'f-built',
        projectId: 'p1',
        text: 'Built the payments queue for refunds and documented retries.',
      });
      yield* act(addFactServer, {
        id: 'f-doc',
        projectId: 'p1',
        text: 'Documented the payments queue service.',
      });
      yield* act(addJobServer, {
        id: 'j3',
        url: '',
        read: false,
        company: 'Fernwick Maps',
        title: 'Platform Engineer',
        place: 'Oslo',
        posting: 'Build payment queues and document queue services.',
      });
      yield* runJobs;
      yield* act(writeResumeServer, { id: 'j3' });
      yield* runJobs;
      return yield* Resumes.findResume(yield* Database2.Database, org, 'j3');
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), modelA.layer))),
  );
  expect(resumeA?.lines.map((line) => [line.text, line.factIds])).toEqual([
    ['Built the payments queue service for refunds', ['f-built']],
    ['Documented the payments queue service.', ['f-doc']],
  ]);

  // Part B: twice-refused bullet mentioning only the lower-ranked fact still falls back to the highest-ranked fact.
  const modelB = Model.fakeModel();
  modelB.answer(
    rating,
    {
      json: {
        slots: [
          {
            slotId: 'S1',
            part: 'Action',
            text: 'Director who mentored engineers on the payments queue',
          },
        ],
      },
    },
    {
      json: {
        slots: [
          {
            slotId: 'S1',
            part: 'Action',
            text: 'Principal who mentored engineers on the payments queue',
          },
        ],
      },
    },
    { json: { summary: [] } },
  );
  const resumeB = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addRoleServer, {
        id: 'r1',
        employer: 'Quillfeather Systems',
        title: 'Platform Engineer',
        start: '2021-01',
      });
      yield* act(addProjectServer, { id: 'p1', roleId: 'r1', name: 'Payments queue' });
      yield* act(addFactServer, {
        id: 'f-high',
        projectId: 'p1',
        text: 'Cut the payments queue backlog by 40 percent.',
        tier: 'impact',
      });
      yield* act(addFactServer, {
        id: 'f-low',
        projectId: 'p1',
        text: 'Mentored engineers on the payments queue.',
        tier: 'ops',
      });
      yield* act(addJobServer, {
        id: 'j4',
        url: '',
        read: false,
        company: 'Fernwick Maps',
        title: 'Platform Engineer',
        place: 'Oslo',
        posting: 'Run the payments queue.',
      });
      yield* runJobs;
      yield* act(writeResumeServer, { id: 'j4' });
      yield* runJobs;
      return yield* Resumes.findResume(yield* Database2.Database, org, 'j4');
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), modelB.layer))),
  );
  expect(resumeB?.lines[0]?.factIds).toEqual(['f-high']);
  expect(resumeB?.lines[0]?.text).toBe('Cut the payments queue backlog by 40 percent.');
});
