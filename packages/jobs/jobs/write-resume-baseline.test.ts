import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { addTechnologyServer } from '@repo/bank/commands/add-technology.server';
import { editFactServer } from '@repo/bank/commands/edit-fact.server';
import * as Actor from '@repo/identity/testing/actor';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { writeResumeServer } from '@repo/jobs/commands/write-resume.server';
import * as Resume from '@repo/jobs/contract/resume';
import * as RateJob from '@repo/jobs/jobs/rate-job';
import { readPosting } from '@repo/jobs/jobs/read-posting';
import * as WriteResume from '@repo/jobs/jobs/write-resume';
import * as Resumes from '@repo/jobs/repo/resumes';
import * as Jobs from '@repo/jobs/testing/jobs';
import * as Model from '@repo/model/testing/model';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import * as JobRunnerServer from '@repo/sync/runtime/job-runner.server';
import * as Database2 from '@repo/sync/service/database';
import * as EventLog2 from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Effect } from 'effect';

const org = Actor.testActor.organizationId;
let stamp = 0;
const nextAt = () => new Date(Date.UTC(2026, 11, 10, 12, 0, stamp++)).toISOString();

function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog2.EventLog;
    yield* log.commit(org, `baseline-test:${stamp++}`, (tx) =>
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

const seedBank = Effect.gen(function* () {
  yield* act(addRoleServer, {
    id: 'r-now',
    employer: 'Quillfeather Systems',
    title: 'Senior Software Engineer',
    start: '2023-01',
  });
  yield* act(addProjectServer, { id: 'p-1-core', roleId: 'r-now', name: 'LedgerCore' });
  yield* act(addProjectServer, { id: 'p-2-rev', roleId: 'r-now', name: 'PayFlow' });
  yield* act(addProjectServer, { id: 'p-3-ops', roleId: 'r-now', name: 'QueueSync' });
  yield* act(addTechnologyServer, { projectId: 'p-3-ops', name: 'PostgreSQL', key: 'postgresql' });
  yield* act(addFactServer, {
    id: 'f-core',
    projectId: 'p-1-core',
    text: 'Architected LedgerCore invoicing generating $12K/mo recurring revenue.',
    tier: 'impact',
  });
  yield* act(addFactServer, {
    id: 'f-rev',
    projectId: 'p-2-rev',
    text: 'Launched PayFlow billing generating $10K/mo recurring profit with 90% adoption.',
    tier: 'impact',
  });
  yield* act(addFactServer, {
    id: 'f-ops',
    projectId: 'p-3-ops',
    text: 'Built a retry worker pipeline reducing overnight backlog by 40 percent.',
    tier: 'impact',
  });
});

test('targeted resume reuses verified general bullets with zero writer calls when all slots match', async () => {
  const model = Model.fakeModel();
  const generalBullet1 = 'Architected LedgerCore invoicing generating $12K/mo recurring revenue.';
  const generalBullet2 =
    'Launched PayFlow billing generating $10K/mo recurring profit with 90% adoption.';
  const generalBullet3 = 'Built a retry worker pipeline cutting overnight backlog by 40 percent.';
  model.answer(
    // General resume: writer call + check for paraphrased bullet + summary call.
    {
      json: {
        slots: [
          { slotId: 'S1', part: 'Result', text: generalBullet1 },
          { slotId: 'S2', part: 'Result', text: generalBullet2 },
          { slotId: 'S3', part: 'Result', text: generalBullet3 },
        ],
      },
    },
    { json: { checks: [{ line: 1, verdict: 'supported', phrase: '' }] } },
    { json: { summary: [] } },
    // Target job rating (no posting vocab missing from reused bullets).
    {
      json: {
        score: 8,
        recommendation: 'Apply',
        summary: 'Strong fit.',
        strengths: [],
        gaps: [],
      },
    },
    // Targeted resume: ONLY summary call (zero slot writer calls!).
    { json: { summary: [] } },
  );
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      yield* act(writeResumeServer, { id: Resume.generalResumeId });
      yield* runJobs;
      const general = yield* Resumes.findResume(
        yield* Database2.Database,
        org,
        Resume.generalResumeId,
      );
      yield* act(addJobServer, {
        id: 'j-reuse',
        url: '',
        read: false,
        company: 'Fernwick Maps',
        title: 'Staff Engineer',
        place: 'Remote',
        posting: 'Build billing systems.',
      });
      yield* runJobs;
      yield* act(writeResumeServer, { id: 'j-reuse' });
      yield* runJobs;
      const targeted = yield* Resumes.findResume(yield* Database2.Database, org, 'j-reuse');
      return { general, targeted };
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );
  expect(result.general?.state).toBe('ready');
  expect(result.targeted?.state).toBe('ready');
  expect(result.targeted?.lines).toEqual(result.general?.lines);
  // 3 calls for general + 1 rating + 1 summary = 5 total (no writer call for targeted bullets).
  expect(model.requests).toHaveLength(5);
  expect(model.requests[4]?.question).toContain('The target job: Staff Engineer at Fernwick Maps.');
});

test('a targeted point rewrite that fails twice falls back to the verified general bullet instead of a raw refused fact', async () => {
  const model = Model.fakeModel();
  const generalBullet1 = 'Architected LedgerCore invoicing generating $12K/mo recurring revenue.';
  const generalBullet2 =
    'Launched PayFlow billing generating $10K/mo recurring profit with 90% adoption.';
  const generalBullet3 = 'Built a retry worker pipeline cutting overnight backlog by 40 percent.';
  model.answer(
    // General resume: writer + check + summary.
    {
      json: {
        slots: [
          { slotId: 'S1', part: 'Result', text: generalBullet1 },
          { slotId: 'S2', part: 'Result', text: generalBullet2 },
          { slotId: 'S3', part: 'Result', text: generalBullet3 },
        ],
      },
    },
    { json: { checks: [{ line: 1, verdict: 'supported', phrase: '' }] } },
    { json: { summary: [] } },
    // Target job rating matching PostgreSQL on QueueSync (generalBullet3 does not mention "PostgreSQL").
    {
      json: {
        score: 8,
        recommendation: 'Apply',
        summary: 'PostgreSQL queue fit.',
        strengths: [],
        gaps: [],
        qualifications: [
          { kind: 'required', text: 'PostgreSQL retry workers', status: 'found', facts: ['F3'] },
        ],
      },
    },
    // Targeted writer tries only S3, gets refused twice (unsupported title claim).
    {
      json: {
        slots: [
          {
            slotId: 'S3',
            part: 'Result',
            text: 'Director who led PostgreSQL retry workers cutting backlog by 40 percent.',
          },
        ],
      },
    },
    {
      json: {
        slots: [
          {
            slotId: 'S3',
            part: 'Result',
            text: 'Principal who led PostgreSQL retry workers cutting backlog by 40 percent.',
          },
        ],
      },
    },
    { json: { summary: [] } },
  );
  const targeted = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      yield* act(writeResumeServer, { id: Resume.generalResumeId });
      yield* runJobs;
      yield* act(addJobServer, {
        id: 'j-fallback',
        url: '',
        read: false,
        company: 'Fernwick Maps',
        title: 'Backend Engineer',
        place: 'Remote',
        posting: 'Build PostgreSQL retry workers.',
      });
      yield* runJobs;
      yield* act(writeResumeServer, { id: 'j-fallback' });
      yield* runJobs;
      return yield* Resumes.findResume(yield* Database2.Database, org, 'j-fallback');
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );
  expect(targeted?.state).toBe('ready');
  // S1 and S2 reused verbatim; S3 fell back to clean generalBullet3 (no refusal, no raw fact text).
  expect(targeted?.lines.map((line) => [line.text, line.refused])).toEqual([
    [generalBullet1, undefined],
    [generalBullet2, undefined],
    [generalBullet3, undefined],
  ]);
  // The targeted writer prompt included only S3, never S1 or S2.
  expect(model.requests[4]?.question).toContain('Slot S3');
  expect(model.requests[4]?.question).not.toContain('Slot S1');
  expect(model.requests[4]?.question).not.toContain('Slot S2');
});

test('a general bullet whose underlying fact changed since general was saved is not reused', async () => {
  const model = Model.fakeModel();
  const updatedFactText =
    'Launched PayFlow billing generating $15K/mo recurring profit with 92% adoption.';
  model.answer(
    {
      json: {
        slots: [
          {
            slotId: 'S1',
            part: 'Result',
            text: 'Architected LedgerCore invoicing generating $12K/mo recurring revenue.',
          },
          {
            slotId: 'S2',
            part: 'Result',
            text: 'Launched PayFlow billing generating $10K/mo recurring profit with 90% adoption.',
          },
          {
            slotId: 'S3',
            part: 'Result',
            text: 'Built a retry worker pipeline cutting overnight backlog by 40 percent.',
          },
        ],
      },
    },
    { json: { checks: [{ line: 1, verdict: 'supported', phrase: '' }] } },
    { json: { summary: [] } },
    {
      json: { score: 8, recommendation: 'Apply', summary: 'Fit.', strengths: [], gaps: [] },
    },
    // S2 is stale after editFactServer, so only S2 goes to the writer!
    {
      json: {
        slots: [{ slotId: 'S2', part: 'Result', text: updatedFactText }],
      },
    },
    { json: { summary: [] } },
  );
  const targeted = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      yield* act(writeResumeServer, { id: Resume.generalResumeId });
      yield* runJobs;
      yield* act(editFactServer, { id: 'f-rev', text: updatedFactText });
      yield* act(addJobServer, {
        id: 'j-stale',
        url: '',
        read: false,
        company: 'Fernwick Maps',
        title: 'Staff Engineer',
        place: 'Remote',
        posting: 'Build billing systems.',
      });
      yield* runJobs;
      yield* act(writeResumeServer, { id: 'j-stale' });
      yield* runJobs;
      return yield* Resumes.findResume(yield* Database2.Database, org, 'j-stale');
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );
  expect(targeted?.lines[1]?.text).toBe(updatedFactText);
  expect(targeted?.lines[2]?.text).toBe(
    'Built a retry worker pipeline cutting overnight backlog by 40 percent.',
  );
  expect(model.requests[4]?.question).toContain('Slot S2');
  expect(model.requests[4]?.question).not.toContain('Slot S1');
  expect(model.requests[4]?.question).not.toContain('Slot S3');
});
