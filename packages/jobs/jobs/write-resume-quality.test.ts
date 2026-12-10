import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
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

const org = testActor.organizationId;
let stamp = 0;
const nextAt = () => new Date(Date.UTC(2026, 11, 9, 12, 0, stamp++)).toISOString();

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

test('multi-fact synthesis with inflected verbs sends both facts to the verifier and keeps both citations', async () => {
  const model = fakeModel();
  model.answer(
    {
      json: {
        score: 8,
        recommendation: 'Apply',
        summary: 'Strong match for a Staff Forward Deployed Engineer leading AI systems.',
        strengths: [{ text: 'Cross-team CMS delivery', facts: ['F1', 'F2'] }],
        gaps: [{ text: 'No published Rust kernel experience', kind: 'skill' }],
        qualifications: [
          { kind: 'required', text: 'CMS architecture', status: 'found', facts: ['F1'] },
          {
            kind: 'required',
            text: 'Cross-team scope delivery',
            status: 'found',
            facts: ['F2'],
          },
        ],
      },
    },
    // Slot writer combines f-cms + f-coord using inflected "coordinating" (source says "Coordinated")
    // while concisely omitting the long list of team names from f-coord.
    {
      json: {
        slots: [
          {
            slotId: 'S1',
            part: 'Action',
            text: 'Drove launch of a CMS-managed packages rendering engine, coordinating teams to define scope and guide delivery',
          },
        ],
      },
    },
    // Verifier receives BOTH facts (not pre-narrowed to f-cms alone) and passes the synthesis.
    { json: { checks: [{ line: 1, verdict: 'supported', phrase: '' }] } },
    // Summary step produces a concise 1-sentence summary citing B1.
    {
      json: {
        summary: [
          {
            text: 'Platform Engineer at Quillfeather Systems who launched a CMS-managed packages rendering engine across teams.',
            bullets: ['B1'],
          },
        ],
      },
    },
    { json: { checks: [{ line: 1, verdict: 'supported', phrase: '' }] } },
  );

  const resume = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addRoleServer, {
        id: 'r1',
        employer: 'Quillfeather Systems',
        title: 'Platform Engineer',
        start: '2022-03',
      });
      yield* act(addProjectServer, { id: 'p1', roleId: 'r1', name: 'CMS rendering platform' });
      yield* act(addFactServer, {
        id: 'f-cms',
        projectId: 'p1',
        text: 'Drove the architecture and launch of a CMS-managed packages-page rendering engine for web subscriptions.',
      });
      yield* act(addFactServer, {
        id: 'f-coord',
        projectId: 'p1',
        text: 'Coordinated Product, Design, Billing, CMS, Content API, Testing, and Web teams to define scope, align on implementation details, and guide delivery of the CMS-managed rendering engine.',
      });
      yield* act(addJobServer, {
        id: 'j1',
        url: '',
        read: false,
        company: 'Fernwick Maps',
        title: 'Staff Forward Deployed Engineer',
        place: 'Oslo',
        posting: 'Build CMS architecture and coordinate cross-team scope delivery.',
      });
      yield* runJobs;
      yield* act(writeResumeServer, { id: 'j1' });
      yield* runJobs;
      return yield* findResume(yield* Database, org, 'j1');
    }).pipe(Effect.provide(JobsTest(fakeBoards(), model.layer))),
  );

  // Verifier request (#2) must include BOTH facts before narrowing runs.
  const verifyQuestion = String(model.requests[2]?.question ?? '');
  expect(verifyQuestion).toContain('Drove the architecture and launch of a CMS-managed');
  expect(verifyQuestion).toContain('Coordinated Product, Design, Billing, CMS, Content API');

  // Accepted synthesis keeps BOTH factIds (stemmed matching keeps coordinating -> coordinated even when only a subset of unique words appear).
  const actionLines = resume?.lines.filter((line) => line.part !== 'Summary') ?? [];
  expect(actionLines.map((line) => [line.text, line.factIds])).toEqual([
    [
      'Drove launch of a CMS-managed packages rendering engine, coordinating teams to define scope and guide delivery',
      ['f-cms', 'f-coord'],
    ],
  ]);

  // Summary prompt omits raw fit.summary and fit.gaps prose that can lure ungrounded words.
  const summaryQuestion = String(model.requests[3]?.question ?? '');
  expect(summaryQuestion).not.toContain('No published Rust kernel experience');
  expect(summaryQuestion).not.toContain('Strong match for a Staff Forward Deployed Engineer');
  expect(summaryQuestion).toContain('Cross-team CMS delivery');
});

test('summary prompt marks side-project bullets so the writer keeps them separate from employer headers', async () => {
  const model = fakeModel();
  model.answer(
    {
      json: {
        score: 8,
        recommendation: 'Apply',
        summary: 'Good match.',
        strengths: [{ text: 'Live sports app', facts: ['F2'] }],
        gaps: [],
        qualifications: [
          { kind: 'required', text: 'Live sports data', status: 'found', facts: ['F2'] },
        ],
      },
    },
    {
      json: {
        slots: [
          {
            slotId: 'S1',
            part: 'Action',
            text: 'Owned billing services at Quillfeather Systems.',
          },
          {
            slotId: 'S2',
            part: 'Result',
            text: 'Published a live basketball analytics app.',
          },
        ],
      },
    },
    { json: { summary: [] } },
  );

  await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addRoleServer, {
        id: 'r1',
        employer: 'Quillfeather Systems',
        title: 'Platform Engineer',
        start: '2022-03',
      });
      yield* act(addRoleServer, {
        id: 'r-side',
        employer: 'Hoops Lab',
        title: 'Creator',
        kind: 'side',
        start: '2021-01',
      });
      yield* act(addProjectServer, { id: 'p1', roleId: 'r1', name: 'Billing' });
      yield* act(addProjectServer, { id: 'p-side', roleId: 'r-side', name: 'Basketball app' });
      yield* act(addFactServer, {
        id: 'f1',
        projectId: 'p1',
        text: 'Owned billing services at Quillfeather Systems.',
      });
      yield* act(addFactServer, {
        id: 'f-side',
        projectId: 'p-side',
        text: 'Published a live basketball analytics app.',
      });
      yield* act(addJobServer, {
        id: 'j2',
        url: '',
        read: false,
        company: 'Courtview',
        title: 'Staff Engineer',
        place: 'Oslo',
        posting: 'Build live sports data systems.',
      });
      yield* runJobs;
      yield* act(writeResumeServer, { id: 'j2' });
      yield* runJobs;
    }).pipe(Effect.provide(JobsTest(fakeBoards(), model.layer))),
  );

  const summaryQuestion = String(model.requests[2]?.question ?? '');
  expect(summaryQuestion).toContain(
    'B2 [side project]: Published a live basketball analytics app.',
  );
  expect(summaryQuestion).toContain('B1: Owned billing services at Quillfeather Systems.');
});
