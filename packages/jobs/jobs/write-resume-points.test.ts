import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { editFactServer } from '@repo/bank/commands/edit-fact.server';
import { testActor } from '@repo/identity/testing/actor';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { writeResumeServer } from '@repo/jobs/commands/write-resume.server';
import { checkModel, rateJobs, rateNewJobs } from '@repo/jobs/jobs/rate-job';
import { readPosting } from '@repo/jobs/jobs/read-posting';
import { writeResumes } from '@repo/jobs/jobs/write-resume';
import { findResume } from '@repo/jobs/repo/resumes';
import { JobsTest, fakeBoards } from '@repo/jobs/testing/jobs';
import { fakeModel } from '@repo/model/testing/model';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import { runDueJobs } from '@repo/sync/runtime/job-runner.server';
import { Database } from '@repo/sync/service/database';
import { EventLog } from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Effect } from 'effect';

/*
 * Every point of the posting on the resume, with a scripted model: the
 * writer reads each point, code adds a line for a backed point the writer
 * skipped, and an adjacent line holds to its facts like any other line.
 */

const org = testActor.organizationId;
let stamp = 0;
const nextAt = () => new Date(Date.UTC(2026, 11, 8, 12, 0, stamp++)).toISOString();

function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog;
    yield* log.commit(org, `test:${stamp++}`, (tx) =>
      change.run({ at: nextAt(), ...input }, { db: tx, actor: testActor }),
    );
  });
}

const jobs = [readPosting, rateJobs, rateNewJobs, checkModel, writeResumes];
const runJobs = runDueJobs<JobServicesOf<typeof jobs>>(jobs);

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
/** The writer skips the on-call duty, writes one honest adjacent line and one that claims AWS. */
const pointsAnswer = {
  json: {
    summary: [],
    lines: [
      {
        part: 'Result',
        text: 'Cut the queue backlog by 40 percent in one quarter.',
        facts: ['F1'],
      },
      {
        part: 'Result',
        text: 'Cut the payments queue backlog by 40 percent in one quarter',
        facts: ['F1'],
      },
      { part: 'Result', text: 'Cut the queue backlog on AWS by 40 percent', facts: ['F1'] },
    ],
  },
};
const pointsChecks = { json: { checks: [{ line: 1, verdict: 'supported', phrase: '' }] } };

const writePointsResume = (model: ReturnType<typeof fakeModel>) =>
  Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      yield* addTypedJob('j1', pointsPosting);
      yield* runJobs;
      yield* act(writeResumeServer, { id: 'j1' });
      yield* runJobs;
      return yield* readResume;
    }).pipe(Effect.provide(JobsTest(fakeBoards(), model.layer))),
  );

test('the writer reads every point: backed ones with their facts, adjacent ones marked, and the ones the bank does not show', async () => {
  const model = fakeModel();
  model.answer(pointsRating, pointsAnswer, pointsChecks);
  await writePointsResume(model);
  const question = String(model.requests[1]?.question);
  expect(question).toContain('- P1 (required): Queue work in production. Facts: F1');
  expect(question).toContain('- P4 (duty): Write on-call guides. Facts: F2');
  expect(question).toContain('Adjacent points.');
  expect(question).toContain('- P2 (required): Kafka or another message broker. Near facts: F1');
  expect(question).toContain('- P5 (duty): Run incident command. Near facts: F3');
  expect(question).toContain('Write nothing about them:\n- P3 (required): Go');
  expect(question).not.toContain('f-backlog');
  expect(model.requests[1]?.instructions).toContain('An adjacent point');
});

test('code adds a line for a backed point the writer skipped; an adjacent line that cites its facts stays, and one that claims the posting term is refused', async () => {
  const model = fakeModel();
  model.answer(pointsRating, pointsAnswer, pointsChecks);
  const resume = await writePointsResume(model);
  expect(resume?.state).toBe('ready');
  const lines = (resume?.lines ?? []).map(({ basis, ...line }) => {
    expect(basis).toBeTruthy();
    return line;
  });
  expect(lines).toEqual([
    {
      part: 'Result',
      text: 'Cut the queue backlog by 40 percent in one quarter.',
      factIds: ['f-backlog'],
      // The AWS line falls back to this fact, which the resume holds already, so its refusal shows here.
      refused: {
        text: 'Cut the queue backlog on AWS by 40 percent',
        reason: '“AWS” is not in the facts behind this line.',
      },
    },
    // The adjacent line states only what its fact says, so it passes.
    {
      part: 'Result',
      text: 'Cut the payments queue backlog by 40 percent in one quarter',
      factIds: ['f-backlog'],
    },
    // The writer skipped the on-call duty, which the bank backs: code adds its fact as written.
    {
      part: 'Action',
      text: 'Wrote the on-call guide that new engineers use.',
      factIds: ['f-guide'],
    },
  ]);
  // No line claims the adjacent incident point, and nothing is written for Go.
  expect(lines.some((line) => line.factIds.includes('f-reviews'))).toBe(false);
  expect(lines.some((line) => /\bGo\b/u.test(line.text))).toBe(false);
});

const twoPointRating = {
  json: {
    ...rating.json,
    qualifications: [
      { text: 'Queue work in production', kind: 'required', status: 'found', facts: ['F1'] },
      { text: 'Write on-call guides', kind: 'required', status: 'found', facts: ['F2'] },
    ],
  },
};
/** The writer answers the queue point with a bullet, and the on-call point only in the Summary. */
const summaryOnly = {
  json: {
    summary: [{ text: 'Wrote the on-call guide that new engineers use.', facts: ['F2'] }],
    lines: [
      {
        part: 'Result',
        text: 'Cut the queue backlog by 40 percent in one quarter.',
        facts: ['F1'],
      },
    ],
  },
};

test('a Summary line answers no point: code still adds a bullet for a backed point only the Summary cites', async () => {
  const model = fakeModel();
  model.answer(twoPointRating, summaryOnly);
  const resume = await writePointsResume(model);
  expect(resume?.state).toBe('ready');
  expect(resume?.lines.map((line) => [line.part, line.text, line.factIds])).toEqual([
    ['Summary', 'Wrote the on-call guide that new engineers use.', ['f-guide']],
    ['Result', 'Cut the queue backlog by 40 percent in one quarter.', ['f-backlog']],
    ['Action', 'Wrote the on-call guide that new engineers use.', ['f-guide']],
  ]);
});

test('a rating of an older bank adds no line by code: its facts may no longer say its points', async () => {
  const model = fakeModel();
  model.answer(twoPointRating, summaryOnly);
  const resume = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      yield* addTypedJob('j1', pointsPosting);
      yield* runJobs;
      // The fact behind the on-call point changes, and nobody rates the job again.
      yield* act(editFactServer, { id: 'f-guide', text: 'Read the on-call guide once.' });
      yield* act(writeResumeServer, { id: 'j1' });
      yield* runJobs;
      return yield* readResume;
    }).pipe(Effect.provide(JobsTest(fakeBoards(), model.layer))),
  );
  expect(resume?.state).toBe('ready');
  expect(
    resume?.lines.filter((line) => line.part !== 'Summary').map((line) => line.factIds),
  ).toEqual([['f-backlog']]);
});
