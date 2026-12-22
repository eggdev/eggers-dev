import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { editFactServer } from '@repo/bank/commands/edit-fact.server';
import * as Actor from '@repo/identity/testing/actor';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { writeResumeServer } from '@repo/jobs/commands/write-resume.server';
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

/*
 * Every point of the posting on the resume, with a scripted model: the plan
 * gives each point a slot and the writer reads it there, a skipped or
 * refused slot is written once more, and code adds a line for a backed point
 * that a slot refused twice dropped. An adjacent line holds to its facts.
 */

const org = Actor.testActor.organizationId;
let stamp = 0;
const nextAt = () => new Date(Date.UTC(2026, 11, 8, 12, 0, stamp++)).toISOString();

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

/** An invented bank: one role, one project and three facts, F1, F2 and F3 in the prompt. */
const seedBank = Effect.gen(function* () {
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
    text: 'Cut the queue backlog by 40 percent in one quarter.',
  });
  yield* act(addFactServer, {
    id: 'f-guide',
    projectId: 'p1',
    text: 'Wrote the on-call guide that new engineers use.',
  });
  yield* act(addFactServer, {
    id: 'f-reviews',
    projectId: 'p1',
    text: 'Led incident reviews for a team of 8.',
  });
});

const addTypedJob = (id: string, posting: string) =>
  act(addJobServer, {
    id,
    url: '',
    read: false,
    company: 'Brindlewood Maps',
    title: 'Platform Engineer',
    place: 'Oslo',
    posting,
  });

const readResume = Effect.gen(function* () {
  return yield* Resumes.findResume(yield* Database2.Database, org, 'j1');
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

/** A posting with qualifications and duties, and a rating that found some of each. */
const pointsPosting = [
  'What you will do:',
  '- Run the payments queue',
  '- Write on-call guides',
  '- Run incident command',
  'Requirements:',
  '- Queue work in production',
  '- Kafka or another message broker',
  '- Go',
].join('\n');
const pointsRating = {
  json: {
    ...rating.json,
    qualifications: [
      { text: 'Queue work in production', kind: 'required', status: 'found', facts: ['F1'] },
      // Adjacent: the bank shows queue work, not Kafka.
      {
        text: 'Kafka or another message broker',
        kind: 'required',
        status: 'unclear',
        facts: ['F1'],
      },
      { text: 'Go', kind: 'required', status: 'missing', facts: [] },
    ],
    duties: [
      { text: 'Write on-call guides', status: 'found', facts: ['F2'] },
      // Adjacent, and no line will answer it: code adds nothing for it.
      { text: 'Run incident command', status: 'unclear', facts: ['F3'] },
    ],
  },
};
const noSummary = { json: { summary: [] } };
const supported = { json: { checks: [{ line: 1, verdict: 'supported', phrase: '' }] } };
/** The three slots: F3 (the highest), F1 and F2. The writer skips the on-call slot, and claims AWS for the queue. */
const pointsAnswer = {
  json: {
    slots: [
      {
        slotId: 'S1',
        part: 'Action',
        text: 'Led incident reviews for a team of 8 on the payments queue',
      },
      { slotId: 'S2', part: 'Result', text: 'Cut the queue backlog on AWS by 40 percent' },
    ],
  },
};
/** The rewrite: the queue line holds to its fact now, and the on-call slot is skipped again. */
const pointsRewrite = {
  json: {
    slots: [
      {
        slotId: 'S2',
        part: 'Result',
        text: 'Cut the payments queue backlog by 40 percent in one quarter',
      },
    ],
  },
};

const writePointsResume = (model: ReturnType<typeof Model.fakeModel>) =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      yield* addTypedJob('j1', pointsPosting);
      yield* runJobs;
      yield* act(writeResumeServer, { id: 'j1' });
      yield* runJobs;
      return yield* readResume;
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );

test('the writer reads each point on the slot that answers it: backed ones, adjacent ones marked, and none the bank does not show', async () => {
  const model = Model.fakeModel();
  model.answer(pointsRating, pointsAnswer, supported, pointsRewrite, supported, noSummary);
  await writePointsResume(model);
  const question = String(model.requests[1]?.question);
  expect(question).toContain(
    'Slot S2\nRole: Platform Engineer, Quillfeather Systems, Jan 2021 – Present\nProject: Payments queue\nFacts:\n- [1] Cut the queue backlog by 40 percent in one quarter.\nPosting points it answers: Queue work in production\nAdjacent points, near work only: Kafka or another message broker',
  );
  expect(question).toContain('Posting points it answers: Write on-call guides');
  expect(question).toContain('Adjacent points, near work only: Run incident command');
  expect(question).not.toContain('Go');
  expect(question).not.toContain('f-backlog');
  expect(model.requests[1]?.instructions).toContain('An adjacent point');
});

test('a skipped or refused slot is written once more with its reason; one skipped twice keeps its fact as written, and an adjacent line that holds to its facts stays', async () => {
  const model = Model.fakeModel();
  model.answer(pointsRating, pointsAnswer, supported, pointsRewrite, supported, noSummary);
  const resume = await writePointsResume(model);
  expect(resume?.state).toBe('ready');
  const lines = (resume?.lines ?? []).map(({ basis, ...line }) => {
    expect(basis).toBeTruthy();
    return line;
  });
  expect(lines).toEqual([
    // The adjacent incident point: the line states only what its fact says, so it passes.
    {
      part: 'Action',
      text: 'Led incident reviews for a team of 8 on the payments queue',
      factIds: ['f-reviews'],
    },
    // The AWS line was refused, and its rewrite holds to its fact.
    {
      part: 'Result',
      text: 'Cut the payments queue backlog by 40 percent in one quarter',
      factIds: ['f-backlog'],
    },
    // The writer skipped the on-call slot twice: its fact goes in as written.
    {
      part: 'Action',
      text: 'Wrote the on-call guide that new engineers use.',
      factIds: ['f-guide'],
    },
  ]);
  const rewrite = String(model.requests[3]?.question);
  expect(rewrite).toContain(
    'Refused once: "Cut the queue backlog on AWS by 40 percent". Why: “AWS” is not in the facts behind this line.',
  );
  expect(rewrite).toContain('Refused once: "(no line)". Why: No line was written for this slot.');
  expect(lines.some((line) => /\bGo\b|AWS/u.test(line.text))).toBe(false);
});

/**
 * One role with one project of two related facts, so one slot holds both:
 * the retry fact, added first, and the backlog fact, which the owner marked
 * an outcome and so ranks first. The rating backs a point by the retry fact.
 */
const seedCluster = Effect.gen(function* () {
  yield* act(addRoleServer, {
    id: 'r1',
    employer: 'Quillfeather Systems',
    title: 'Platform Engineer',
    start: '2021-01',
  });
  yield* act(addProjectServer, { id: 'p1', roleId: 'r1', name: 'Payments queue' });
  yield* act(addFactServer, {
    id: 'f-1-retry',
    projectId: 'p1',
    text: 'Rebuilt the payments queue retry worker.',
    tier: 'implementation',
  });
  yield* act(addFactServer, {
    id: 'f-2-backlog',
    projectId: 'p1',
    text: 'Cut the payments queue backlog by 40 percent in one quarter.',
    tier: 'impact',
  });
  yield* addTypedJob('j1', pointsPosting);
});
const retryRating = {
  json: {
    ...rating.json,
    qualifications: [{ text: 'Retry workers', kind: 'required', status: 'found', facts: ['F1'] }],
  },
};
const inflated = (text: string) => ({ json: { slots: [{ slotId: 'S1', part: 'Result', text }] } });

const writeCluster = (model: ReturnType<typeof Model.fakeModel>, edit: boolean) =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* seedCluster;
      yield* runJobs;
      if (edit) {
        // The retry fact changes, and nobody rates the job again.
        yield* act(editFactServer, {
          id: 'f-1-retry',
          text: 'Rebuilt the payments queue retry worker in Go.',
        });
      }
      yield* act(writeResumeServer, { id: 'j1' });
      yield* runJobs;
      return yield* readResume;
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );

test('a slot refused twice falls back to its highest fact, not its first one, and code adds the backed point that fallback dropped', async () => {
  const model = Model.fakeModel();
  model.answer(
    retryRating,
    inflated('Cut the payments queue backlog by 60% with a new retry worker'),
    inflated('Cut the payments queue backlog by 60% in one quarter'),
    noSummary,
  );
  const resume = await writeCluster(model, false);
  expect(resume?.state).toBe('ready');
  expect(
    resume?.lines.map((line) => [line.text, line.factIds, line.refused?.reason ?? '']),
  ).toEqual([
    [
      'Cut the payments queue backlog by 40 percent in one quarter.',
      ['f-2-backlog'],
      '“60%” is not in the facts behind this line.',
    ],
    ['Rebuilt the payments queue retry worker.', ['f-1-retry'], ''],
  ]);
  // The writer saw both facts in one slot, the outcome first.
  expect(String(model.requests[1]?.question)).toContain(
    '- [1] Cut the payments queue backlog by 40 percent in one quarter.\n- [2] Rebuilt the payments queue retry worker.',
  );
});

test('a rating of an older bank adds no line by code: its facts may no longer say its points', async () => {
  const model = Model.fakeModel();
  model.answer(
    retryRating,
    inflated('Cut the payments queue backlog by 60% with a new retry worker'),
    inflated('Cut the payments queue backlog by 60% in one quarter'),
    noSummary,
  );
  const resume = await writeCluster(model, true);
  expect(resume?.state).toBe('ready');
  expect(resume?.lines.map((line) => line.factIds)).toEqual([['f-2-backlog']]);
});
