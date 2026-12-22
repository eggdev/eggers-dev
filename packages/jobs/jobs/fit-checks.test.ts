import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { addTechnologyServer } from '@repo/bank/commands/add-technology.server';
import * as Actor from '@repo/identity/testing/actor';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { editPreferencesServer } from '@repo/jobs/commands/edit-preferences.server';
import { rateJobServer } from '@repo/jobs/commands/rate-job.server';
import * as RateJob from '@repo/jobs/jobs/rate-job';
import * as Fits from '@repo/jobs/repo/fits';
import * as Jobs from '@repo/jobs/testing/jobs';
import * as Model from '@repo/model/testing/model';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import * as JobRunnerServer from '@repo/sync/runtime/job-runner.server';
import * as Database2 from '@repo/sync/service/database';
import * as EventLog2 from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Effect } from 'effect';

/*
 * The checks of a fit rating past its score, with a scripted model: the hard
 * stops that end a rating before any model call, the graded qualifications,
 * the skill evidence and the typed gaps.
 */

const org = Actor.testActor.organizationId;
let stamp = 0;
const nextAt = () => new Date(Date.UTC(2026, 10, 21, 12, 0, stamp++)).toISOString();

/** Runs a command the way the sync server does: its server change inside a commit. */
function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog2.EventLog;
    yield* log.commit(org, `test:${stamp++}`, (tx) =>
      change.run(input, { db: tx, actor: Actor.testActor }),
    );
  });
}

const jobs = [RateJob.rateJobs, RateJob.rateNewJobs, RateJob.checkModel];
const runJobs = JobRunnerServer.runDueJobs<JobServicesOf<typeof jobs>>(jobs);

const fits = Effect.gen(function* () {
  return yield* Fits.readFits(yield* Database2.Database, org);
});

/** An invented bank: one role, one project and two facts, F1 and F2 in the prompt. */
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
});

/** The bank with Next.js confirmed on the payments queue and on a side project. */
const seedTechnologies = Effect.gen(function* () {
  yield* seedBank;
  yield* act(addProjectServer, { id: 'p2', roleId: '', name: 'Recipe site', at: nextAt() });
  yield* act(addTechnologyServer, {
    projectId: 'p1',
    key: 'nextjs',
    name: 'Next.js',
    at: nextAt(),
  });
  yield* act(addTechnologyServer, {
    projectId: 'p2',
    key: 'nextjs',
    name: 'Next.js',
    at: nextAt(),
  });
});

/** A typed job with posting text, added by hand. */
const addTypedJob = (id: string, posting: string) =>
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

const goodAnswer = {
  json: {
    score: 7,
    recommendation: 'Apply',
    summary: 'Your queue work fits most of the posting.',
    strengths: [{ text: 'Has cut a queue backlog by 40 percent', facts: ['F1'] }],
    gaps: ['The posting asks for Go. The bank names no Go work.'],
  },
};

/** Sets the hard stops, as the form on the watching screen does. */
const setHardStops = (input: object) => act(editPreferencesServer, { ...input, at: nextAt() });

/** A typed job on-site in Paris, as the owner adds it by hand. */
const addOnSiteJob = (id: string) =>
  act(addJobServer, {
    id,
    url: '',
    read: false,
    company: 'Brindlewood Maps',
    title: 'Platform Engineer',
    place: 'Paris',
    posting: 'Run the platform. This role is on-site in our Paris office. Know Go.',
    at: nextAt(),
  });

const parisStop = {
  kind: 'place',
  text: 'This job is on-site in Paris, which is not one of your places.',
};

test('a job that fails a hard stop is Skip with its reason, and no model is called', async () => {
  const model = Model.fakeModel();
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      yield* setHardStops({ places: ['Oslo'] });
      yield* addOnSiteJob('j1');
      yield* runJobs;
      const db = yield* Database2.Database;
      return { fits: yield* fits, counted: yield* Fits.ratingsSince(db, org, new Date(0)) };
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );
  expect(model.requests).toHaveLength(0);
  expect(result.fits[0]).toMatchObject({
    id: 'j1',
    state: 'rated',
    score: 1,
    recommendation: 'Skip',
    summary: RateJob.stoppedSummary,
    stops: [parisStop],
    strengths: [],
    qualifications: [],
    skills: [],
  });
  // A stop calls no model, so it does not count toward the daily cap.
  expect(result.counted).toBe(0);
});

test('a hard stop needs no model and no fact: an asked rating stops even with the model off', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* setHardStops({ needsSponsorship: true });
      yield* act(addJobServer, {
        id: 'j1',
        url: '',
        read: false,
        company: 'Brindlewood Maps',
        title: 'Platform Engineer',
        place: 'Oslo',
        posting: 'Run the platform. We are unable to sponsor visas.',
        at: nextAt(),
      });
      yield* runJobs;
      return yield* fits;
    }).pipe(Effect.provide(Jobs.JobsTest())),
  );
  expect(result[0]).toMatchObject({
    state: 'rated',
    recommendation: 'Skip',
    stops: [
      {
        kind: 'sponsorship',
        text: 'You need a visa sponsor, and the posting says it does not sponsor: “We are unable to sponsor visas.”',
      },
    ],
  });
});

test('a job the stops let through is rated by the model, and "Rate again" checks the stops again', async () => {
  const model = Model.fakeModel();
  model.answer(goodAnswer);
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      yield* setHardStops({ places: ['Oslo', 'Paris'] });
      yield* addOnSiteJob('j1');
      yield* runJobs;
      const first = yield* fits;
      yield* setHardStops({ places: ['Oslo'] });
      yield* act(rateJobServer, { id: 'j1', at: nextAt() });
      yield* runJobs;
      return { first, second: yield* fits };
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );
  expect(model.requests).toHaveLength(1);
  expect(result.first[0]).toMatchObject({ score: 7, stops: [] });
  expect(result.second[0]).toMatchObject({ score: 1, recommendation: 'Skip', stops: [parisStop] });
});

const graded = [
  'Brindlewood Maps runs the queues behind its maps.',
  'Requirements:',
  '- 3+ years running queues in production',
  '- Experience with Go',
  '- A degree in geography',
  'Nice to have',
  '- On-call experience',
  'You build in Next.js and TypeScript, with services in Go.',
].join('\n');

const gradedAnswer = {
  json: {
    ...goodAnswer.json,
    score: 9,
    recommendation: 'Apply',
    gaps: [
      { text: 'The posting asks for a degree in geography. The bank names none.', kind: 'other' },
      { text: 'The posting asks for Go. The bank names no Go work.', kind: 'skill' },
    ],
    qualifications: [
      {
        text: '3+ years running queues in production',
        kind: 'required',
        status: 'found',
        facts: ['F1'],
      },
      // Found with no fact the bank holds is only unclear.
      { text: 'Experience with Go', kind: 'required', status: 'found', facts: ['F99'] },
      { text: 'A degree in geography', kind: 'required', status: 'missing', facts: [] },
      // The model says required; the posting's heading says preferred.
      { text: 'On-call experience', kind: 'required', status: 'found', facts: ['F2'] },
    ],
    skills: [
      { name: 'Go', status: 'unclear', facts: ['F1'] },
      { name: 'on-call', status: 'found', facts: ['F2'] },
      // Not in the posting, so it is no skill of the posting.
      { name: 'Kubernetes', status: 'found', facts: ['F1'] },
    ],
  },
};

test('a rating grades the required and preferred qualifications, caps the score at a missing required one, and shows the skill evidence', async () => {
  const model = Model.fakeModel();
  model.answer(gradedAnswer);
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedTechnologies;
      yield* addTypedJob('j1', graded);
      yield* runJobs;
      return yield* fits;
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );
  const question = model.requests[0]?.question ?? '';
  expect(question).toContain('- Required: 3+ years running queues in production');
  expect(question).toContain('- Preferred: On-call experience');
  expect(question).toContain("The studio's level check:");
  expect(question.indexOf('- Preferred: On-call experience')).toBeLessThan(
    question.indexOf('<posting>'),
  );
  const [fit] = result;
  expect(fit?.qualifications).toEqual([
    {
      kind: 'required',
      text: '3+ years running queues in production',
      status: 'found',
      factIds: ['f-backlog'],
    },
    { kind: 'required', text: 'Experience with Go', status: 'unclear', factIds: [] },
    { kind: 'required', text: 'A degree in geography', status: 'missing', factIds: [] },
    { kind: 'preferred', text: 'On-call experience', status: 'found', factIds: ['f-guide'] },
  ]);
  // One required of three found: grade D. A missing required one caps the score, and no capped rating says Apply.
  expect(fit?.grade).toBe('D');
  expect(fit?.score).toBe(6);
  expect(fit?.recommendation).toBe('Maybe');
  expect(fit?.skills).toEqual([
    { name: 'Next.js', status: 'found', factIds: [], projectIds: ['p1', 'p2'] },
    // Go is not confirmed, so facts near it make it unclear, never found.
    { name: 'Go', status: 'unclear', factIds: ['f-backlog'], projectIds: [] },
    { name: 'TypeScript', status: 'missing', factIds: [], projectIds: [] },
    { name: 'On-call', status: 'found', factIds: ['f-guide'], projectIds: [] },
  ]);
  expect(fit?.gaps).toEqual([
    'The posting asks for a degree in geography. The bank names none.',
    'The posting asks for Go. The bank names no Go work.',
  ]);
  expect(fit?.gapTypes).toEqual(['other', 'skill']);
});

test('the studio adds a missing title and a level apart as typed gaps before the model gaps', async () => {
  const model = Model.fakeModel();
  model.answer(goodAnswer);
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBank;
      yield* act(addJobServer, {
        id: 'j1',
        url: '',
        read: false,
        company: 'Brindlewood Maps',
        title: 'Principal Product Designer',
        place: 'Oslo',
        posting: 'Lead design across teams. 12+ years of design experience.',
        at: nextAt(),
      });
      yield* runJobs;
      return yield* fits;
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );
  const [fit] = result;
  expect(fit?.level).toBe('under');
  expect(fit?.gapTypes).toEqual(['title', 'experience', 'other']);
  expect(fit?.gaps[0]).toBe(
    'No role in the bank has a title like Principal Product Designer. A parser matches titles, so a recruiter may not find you for it.',
  );
  expect(fit?.gaps[1]).toBe(
    'The posting asks for a Principal level with 12+ years of experience, and your roles in the bank start in 2021-01. Show work at that level, or aim a level lower.',
  );
});
