import { expect, test } from 'bun:test';

import { addCertificationServer } from '@repo/bank/commands/add-certification.server';
import { addEducationServer } from '@repo/bank/commands/add-education.server';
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
import * as Jobs from '@repo/jobs/testing/jobs';
import * as Model from '@repo/model/testing/model';
import { editProfileServer } from '@repo/profile/commands/edit-profile.server';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import * as JobRunnerServer from '@repo/sync/runtime/job-runner.server';
import * as Database2 from '@repo/sync/service/database';
import * as EventLog2 from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Effect } from 'effect';

/*
 * The bank fields that a recruiter's parser reads reach the resume writer,
 * and count as sources of the check: a role's standard title and location,
 * a project's scope, and the schools and certifications.
 */

const org = Actor.testActor.organizationId;
let stamp = 0;
const nextAt = () => new Date(Date.UTC(2026, 11, 1, 12, 0, stamp++)).toISOString();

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

const seed = Effect.gen(function* () {
  yield* act(addRoleServer, {
    id: 'r1',
    employer: 'Quillfeather Systems',
    title: 'Platform Engineer',
    standardTitle: 'Senior Software Engineer',
    location: 'Oslo, Norway',
    start: '2021-01',
  });
  yield* act(addProjectServer, {
    id: 'p1',
    roleId: 'r1',
    name: 'Payments queue',
    teamSize: '6 engineers',
  });
  yield* act(addFactServer, {
    id: 'f1',
    projectId: 'p1',
    text: 'Cut the queue backlog by 40 percent in one quarter.',
  });
  yield* act(addEducationServer, {
    id: 'e1',
    school: 'Fernwick University',
    degree: 'BSc',
    field: 'Computer Science',
  });
  yield* act(addCertificationServer, {
    id: 'c1',
    name: 'Cloud Architect',
    issuer: 'Cloudco',
    year: '2023',
  });
  yield* act(editProfileServer, { headline: 'Platform engineer', pitch: 'I keep queues fast.' });
  yield* act(addJobServer, {
    id: 'j1',
    url: '',
    read: false,
    company: 'Brindlewood Maps',
    title: 'Platform Engineer',
    place: 'Oslo',
    posting: 'Run the platform. A degree in computer science helps.',
  });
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

test('the writer reads the standard title, the place and the scope; the summary reads the schools and certifications, and may name a school and the career', async () => {
  const model = Model.fakeModel();
  model.answer(
    rating,
    {
      json: {
        slots: [
          {
            slotId: 'S1',
            part: 'Result',
            text: 'Cut the queue backlog by 40 percent in one quarter.',
          },
        ],
      },
    },
    {
      json: {
        summary: [
          { text: 'Platform engineer with a BSc in Computer Science', bullets: [] },
          // The career envelope: the role's own titles, employer and dates need no bullet.
          {
            text: 'Senior Software Engineer at Quillfeather Systems since Jan 2021, cutting the queue backlog by 40 percent',
            bullets: ['B1'],
          },
        ],
      },
    },
    {
      json: {
        checks: [
          { line: 1, verdict: 'supported', phrase: '' },
          { line: 2, verdict: 'supported', phrase: '' },
        ],
      },
    },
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
  const writer = String(model.requests[1]?.question);
  expect(writer).toContain(
    'Role: Platform Engineer (Senior Software Engineer), Quillfeather Systems, Oslo, Norway, Jan 2021 – Present',
  );
  expect(writer).toContain('Project: Payments queue. Team size: 6 engineers');
  expect(writer).not.toContain('Fernwick');
  const summary = String(model.requests[2]?.question);
  expect(summary).toContain('Education: Fernwick University, BSc, Computer Science');
  expect(summary).toContain('Certification: Cloud Architect, Cloudco, 2023');
  expect(summary).toContain('Earliest job start: Jan 2021');
  expect(
    resume?.lines
      .filter((line) => line.part === 'Summary')
      .map((line) => [line.text, line.refused]),
  ).toEqual([
    ['Platform engineer with a BSc in Computer Science', undefined],
    [
      'Senior Software Engineer at Quillfeather Systems since Jan 2021, cutting the queue backlog by 40 percent',
      undefined,
    ],
  ]);
});

test('a summary past 45 words in all gets its last sentence written once more', async () => {
  const model = Model.fakeModel();
  const long =
    'Platform engineer who keeps queues fast and writes the guides that keep the payments platform calm for every engineer on call through each long night and quiet weekend';
  const supported = { json: { checks: [{ line: 1, verdict: 'supported', phrase: '' }] } };
  model.answer(
    rating,
    {
      json: {
        slots: [
          {
            slotId: 'S1',
            part: 'Result',
            text: 'Cut the queue backlog by 40 percent in one quarter.',
          },
        ],
      },
    },
    {
      json: {
        summary: [
          { text: long, bullets: [] },
          {
            text: 'Cut the queue backlog by 40 percent in one quarter as a Senior Software Engineer at Quillfeather Systems',
            bullets: ['B1'],
          },
        ],
      },
    },
    supported,
    {
      json: {
        summary: [{ text: 'Platform engineer with a BSc in Computer Science', bullets: [] }],
      },
    },
    supported,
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
  expect(String(model.requests[4]?.question)).toContain('past the 45 of both sentences');
  expect(resume?.lines.filter((line) => line.part === 'Summary').map((line) => line.text)).toEqual([
    long,
    'Platform engineer with a BSc in Computer Science',
  ]);
});

test('an unknown summary bullet triggers repair, and summary quotes and profile fallbacks obey the word cap', async () => {
  const model = Model.fakeModel();
  const longFact =
    'Cut the payments queue backlog by 40 percent in one quarter by redesigning retries, worker leases, alert routing, and on-call escalation across six platform engineers and four regional clusters nationwide with zero downtime.';
  const longPitch =
    'Platform engineer building resilient payment queues, distributed retries, observability pipelines, incident playbooks, deployment tooling, capacity models, release checks, and database migrations for high-throughput teams across multiple regions, availability zones, business units, and cloud providers every single day without fail.';
  const supported = { json: { checks: [{ line: 1, verdict: 'supported', phrase: '' }] } };
  model.answer(
    rating,
    {
      json: {
        slots: [{ slotId: 'S1', part: 'Result', text: longFact }],
      },
    },
    // First summary attempt: sentence 1 quotes the 31-word fact (over 30-word cap), sentence 2 cites unknown B99.
    {
      json: {
        summary: [
          { text: longFact, bullets: ['B1'] },
          { text: 'Platform engineer since Jan 2021', bullets: ['B99'] },
        ],
      },
    },
    // Rewrite fixes sentence 1 to a short grounded line, and still leaves sentence 2 citing B99 -> falls back to profile, capped at 45 words.
    {
      json: {
        summary: [
          {
            text: 'Senior Software Engineer at Quillfeather Systems since Jan 2021',
            bullets: ['B1'],
          },
          { text: 'Still citing bad bullet', bullets: ['B99'] },
        ],
      },
    },
    supported,
  );
  const resume = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addRoleServer, {
        id: 'r1',
        employer: 'Quillfeather Systems',
        title: 'Platform Engineer',
        standardTitle: 'Senior Software Engineer',
        start: '2021-01',
      });
      yield* act(addProjectServer, { id: 'p1', roleId: 'r1', name: 'Payments queue' });
      yield* act(addFactServer, { id: 'f1', projectId: 'p1', text: longFact });
      yield* act(editProfileServer, { headline: '', pitch: longPitch });
      yield* act(addJobServer, {
        id: 'j1',
        url: '',
        read: false,
        company: 'Brindlewood Maps',
        title: 'Platform Engineer',
        place: 'Oslo',
        posting: 'Run the platform.',
      });
      yield* runJobs;
      yield* act(writeResumeServer, { id: 'j1' });
      yield* runJobs;
      return yield* Resumes.findResume(yield* Database2.Database, org, 'j1');
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );
  // Request 3 is the summary rewrite: it must include both the length refusal and the unknown B99 refusal.
  const rewrite = String(model.requests[3]?.question);
  expect(rewrite).toContain('B99');
  expect(rewrite).toContain('past the 30 it may hold');
  const summaryLines = resume?.lines.filter((line) => line.part === 'Summary') ?? [];
  // Sentence 1 is kept; sentence 2's 40-word profile fallback would exceed 45 total words (9 + 40 = 49), so capSummaryWords drops it.
  expect(summaryLines.map((line) => line.text)).toEqual([
    'Senior Software Engineer at Quillfeather Systems since Jan 2021',
  ]);
});

test('multi-sentence Inc. and U.S. summaries are refused while U.S. Navy passes, and profile fallback splits headlines cleanly', async () => {
  const model = Model.fakeModel();
  const abbrevMulti = 'Built platforms at Acme Inc. Led hiring.';
  const usMulti = 'Built platforms across the U.S. Oversaw hiring.';
  const usNavy = 'Built tooling for the U.S. Navy.';
  const longFallback =
    'Platform engineer building resilient payment queues, distributed retries, observability pipelines, incident playbooks, deployment tooling, capacity models, release checks, and database migrations for high-throughput teams across multiple regions, availability zones, and cloud providers every single day. I build payment queues.';
  model.answer(
    rating,
    {
      json: {
        slots: [
          { slotId: 'S1', part: 'Result', text: usMulti },
          { slotId: 'S2', part: 'Action', text: usNavy },
        ],
      },
    },
    // Sentence 1 has 2 sentences across sentence-final "U.S." (must refuse); sentence 2 quotes "U.S. Navy." (must pass as 1 sentence).
    {
      json: {
        summary: [
          { text: usMulti, bullets: ['B1'] },
          { text: usNavy, bullets: ['B2'] },
        ],
      },
    },
    // Rewrite still cites unknown B99 -> triggers profile fallback, splitting the 2-sentence Acme Inc. headline into its valid first sentence.
    {
      json: {
        summary: [{ text: 'Still citing bad bullet', bullets: ['B99'] }],
      },
    },
  );
  const resume = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addRoleServer, {
        id: 'r1',
        employer: 'Acme Inc.',
        title: 'Platform Engineer',
        start: '2021-01',
      });
      yield* act(addProjectServer, { id: 'p1', roleId: 'r1', name: 'Payments queue' });
      yield* act(addFactServer, { id: 'f1', projectId: 'p1', text: usMulti });
      yield* act(addFactServer, { id: 'f2', projectId: 'p1', text: usNavy });
      yield* act(editProfileServer, { headline: abbrevMulti, pitch: longFallback });
      yield* act(addJobServer, {
        id: 'j2',
        url: '',
        read: false,
        company: 'Brindlewood Maps',
        title: 'Platform Engineer',
        place: 'Oslo',
        posting: 'Run the platform.',
      });
      yield* runJobs;
      yield* act(writeResumeServer, { id: 'j2' });
      yield* runJobs;
      return yield* Resumes.findResume(yield* Database2.Database, org, 'j2');
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );
  expect(String(model.requests[3]?.question)).toContain('Each summary entry holds one sentence.');
  expect(resume?.lines.filter((line) => line.part === 'Summary').map((line) => line.text)).toEqual([
    'Built platforms at Acme Inc.',
    usNavy,
  ]);
});
