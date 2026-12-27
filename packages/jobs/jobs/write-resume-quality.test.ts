import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { writeResumeServer } from '@repo/jobs/commands/write-resume.server';
import * as RateJob from '@repo/jobs/jobs/rate-job';
import { readPosting } from '@repo/jobs/jobs/read-posting';
import * as WriteResume from '@repo/jobs/jobs/write-resume';
import * as Resumes from '@repo/jobs/repo/resumes';
import * as Discovery from '@repo/jobs/testing/discovery';
import * as Jobs from '@repo/jobs/testing/jobs';
import * as Model from '@repo/model/testing/model';
import * as JobRunnerServer from '@repo/sync/runtime/job-runner.server';
import * as Database2 from '@repo/sync/service/database';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Effect } from 'effect';

const { actAt: act, org } = Discovery;

const jobs = [
  readPosting,
  RateJob.rateJobs,
  RateJob.rateNewJobs,
  RateJob.checkModel,
  WriteResume.writeResumes,
];
const runJobs = JobRunnerServer.runDueJobs<JobServicesOf<typeof jobs>>(jobs);

test('multi-fact synthesis with inflected verbs sends both facts to the verifier and keeps both citations', async () => {
  const model = Model.fakeModel();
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
      return yield* Resumes.findResume(yield* Database2.Database, org, 'j1');
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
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
  const model = Model.fakeModel();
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
          { kind: 'required', text: 'Schema migration CLI', status: 'found', facts: ['F3'] },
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
          {
            slotId: 'S3',
            part: 'Action',
            text: 'Released a standalone schema migration CLI.',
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
      yield* act(addProjectServer, { id: 'p-solo', roleId: '', name: 'Open CLI' });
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
      yield* act(addFactServer, {
        id: 'f-solo',
        projectId: 'p-solo',
        text: 'Released a standalone schema migration CLI.',
      });
      yield* act(addJobServer, {
        id: 'j2',
        url: '',
        read: false,
        company: 'Courtview',
        title: 'Staff Engineer',
        place: 'Oslo',
        posting: 'Build live sports data systems and schema migration tools.',
      });
      yield* runJobs;
      yield* act(writeResumeServer, { id: 'j2' });
      yield* runJobs;
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );

  const summaryQuestion = String(model.requests[2]?.question ?? '');
  expect(summaryQuestion).toContain(
    'B2 [side project]: Published a live basketball analytics app.',
  );
  expect(summaryQuestion).toContain(
    'B3 [side project]: Released a standalone schema migration CLI.',
  );
  expect(summaryQuestion).toContain('B1: Owned billing services at Quillfeather Systems.');
});

test('narrowing preserves shared numeric claims, verifies exact kept citations, blocks short-stem leaks, and keeps 2-sentence summaries on one line', async () => {
  const model = Model.fakeModel();
  model.answer(
    {
      json: {
        score: 8,
        recommendation: 'Apply',
        summary: 'Billing and archiving fit.',
        strengths: [{ text: 'Billing dashboard', facts: ['F1'] }],
        gaps: [],
        qualifications: [
          { kind: 'required', text: 'Billing dashboard', status: 'found', facts: ['F1'] },
          { kind: 'required', text: 'Disaster recovery', status: 'found', facts: ['F5'] },
        ],
      },
    },
    {
      json: {
        slots: [
          // S1 has 3 facts (F1 disputes/refunds, F2 500 customers, F3 500 customers): must retain one 500-customer source so groundedLine stays true.
          {
            slotId: 'S1',
            part: 'Result',
            text: 'Resolved invoice disputes and refunds on the billing dashboard serving 500 customers',
          },
          // S2 has F4 (ledger archiving) + F5 (disaster-recovery process beating deadlines): "beating" must not stem to "be".
          {
            slotId: 'S2',
            part: 'Action',
            text: 'Automated the nightly ledger archiving process so historical records could be retained',
          },
        ],
      },
    },
    // Verifier checks BOTH narrowed rewords (S1 keeps F1+F2; S2 keeps F4 only).
    {
      json: {
        checks: [
          { line: 1, verdict: 'supported', phrase: '' },
          { line: 2, verdict: 'supported', phrase: '' },
        ],
      },
    },
    // Single summary entry with 2 sentences stays on one continuous line with no line breaks.
    {
      json: {
        summary: [
          {
            text: 'Platform Engineer at Quillfeather Systems. Built billing dashboards for 500 customers.',
            bullets: ['B1'],
          },
        ],
      },
    },
    {
      json: {
        checks: [{ line: 1, verdict: 'supported', phrase: '' }],
      },
    },
  );

  const resume = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(addRoleServer, {
        id: 'r1',
        employer: 'Quillfeather Systems',
        title: 'Platform Engineer',
        start: '2022-03',
      });
      yield* act(addProjectServer, { id: 'p-1-bill', roleId: 'r1', name: 'Billing dashboard' });
      yield* act(addFactServer, {
        id: 'f-1-dispute',
        projectId: 'p-1-bill',
        text: 'Resolved invoice disputes and refunds on the billing dashboard.',
      });
      yield* act(addFactServer, {
        id: 'f-2-cust-a',
        projectId: 'p-1-bill',
        text: 'The billing dashboard served 500 customers across enterprise accounts.',
      });
      yield* act(addFactServer, {
        id: 'f-3-cust-b',
        projectId: 'p-1-bill',
        text: 'Maintained uptime for the billing dashboard serving 500 customers.',
      });
      yield* act(addProjectServer, { id: 'p-2-arch', roleId: 'r1', name: 'Ledger archiving' });
      yield* act(addFactServer, {
        id: 'f-4-arch',
        projectId: 'p-2-arch',
        text: 'Automated nightly ledger archiving so historical records remained searchable.',
      });
      yield* act(addFactServer, {
        id: 'f-5-dr',
        projectId: 'p-2-arch',
        text: 'Led the nightly ledger disaster-recovery process beating restoration deadlines.',
      });
      yield* act(addJobServer, {
        id: 'j3',
        url: '',
        read: false,
        company: 'Fernwick Maps',
        title: 'Platform Engineer',
        place: 'Oslo',
        posting: 'Build billing dashboards and run disaster recovery.',
      });
      yield* runJobs;
      yield* act(writeResumeServer, { id: 'j3' });
      yield* runJobs;
      return yield* Resumes.findResume(yield* Database2.Database, org, 'j3');
    }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
  );

  // Verifier request (#2) only receives F4 for line 2 (exact narrowed citations), never unkept F5.
  const verifyQuestion = String(model.requests[2]?.question ?? '');
  expect(verifyQuestion).not.toContain('beating restoration deadlines');

  const summaryTexts = resume?.lines.filter((line) => line.part === 'Summary').map((l) => l.text);
  expect(summaryTexts).toEqual([
    'Platform Engineer at Quillfeather Systems. Built billing dashboards for 500 customers.',
  ]);
  const bullets = resume?.lines.filter((line) => line.part !== 'Summary') ?? [];
  // S1 retains a 500-customer source (f-2-cust-a) alongside f-1-dispute so it stays grounded (not hidden by client).
  const billLine = bullets.find((line) => line.text.includes('500 customers'));
  expect(billLine?.factIds).toEqual(['f-2-cust-a', 'f-1-dispute']);
  // S2 narrows to f-4-arch only ("beating" did not match "be"), so coveredLines adds f-5-dr.
  const archLine = bullets.find((line) => line.text.includes('nightly ledger archiving process'));
  expect(archLine?.factIds).toEqual(['f-4-arch']);
  expect(bullets.some((line) => line.factIds.includes('f-5-dr'))).toBe(true);
});

test.each([
  [
    'Responsible for building the release queue',
    'Start with the action taken',
    'Built the release queue',
  ],
  ['Leveraged a release queue', 'Replace “Leveraged”', 'Built the release queue'],
  [
    'Built a release queue — for deploys',
    'Replace the em dash',
    'Built a release queue — for deploys',
  ],
])(
  'resume rewrites %s and preserves a verbatim fact when repair fails',
  async (draft, reason, retry) => {
    const model = Model.fakeModel();
    const fact = 'Built the release queue — for deploys.';
    const cleanSummary = 'Platform Engineer at Delve. Built the release queue.';
    const supported = { json: { checks: [{ line: 1, verdict: 'supported', phrase: '' }] } };
    model.answer(
      {
        json: {
          score: 8,
          recommendation: 'Apply',
          summary: 'Release queue experience.',
          strengths: [{ text: 'Release queue', facts: ['F1'] }],
          gaps: [],
          qualifications: [
            { kind: 'required', text: 'Release queue', status: 'found', facts: ['F1'] },
          ],
        },
      },
      { json: { slots: [{ slotId: 'S1', part: 'Action', text: draft }] } },
      { json: { slots: [{ slotId: 'S1', part: 'Action', text: retry }] } },
      ...(retry === draft ? [] : [supported]),
      {
        json: {
          summary: [
            {
              text: 'Platform Engineer at Delve. Built not just a queue but a release queue.',
              bullets: ['B1'],
            },
          ],
        },
      },
      { json: { summary: [{ text: cleanSummary, bullets: ['B1'] }] } },
      supported,
    );

    const resume = await Effect.runPromise(
      Effect.gen(function* () {
        yield* act(addRoleServer, {
          id: 'r1',
          employer: 'Delve',
          title: 'Platform Engineer',
          start: '2022-03',
        });
        yield* act(addProjectServer, { id: 'p1', roleId: 'r1', name: 'Release queue' });
        yield* act(addFactServer, { id: 'f1', projectId: 'p1', text: fact });
        yield* act(addJobServer, {
          id: 'j-prose',
          url: '',
          read: false,
          company: 'Courtview',
          title: 'Staff Engineer',
          place: 'Oslo',
          posting: 'Build and maintain the release queue.',
        });
        yield* runJobs;
        yield* act(writeResumeServer, { id: 'j-prose' });
        yield* runJobs;
        return yield* Resumes.findResume(yield* Database2.Database, org, 'j-prose');
      }).pipe(Effect.provide(Jobs.JobsTest(Jobs.fakeBoards(), model.layer))),
    );

    expect(model.requests[2]?.question).toContain(reason);
    expect(model.requests[retry === draft ? 4 : 5]?.question).toContain('State the point directly');
    expect(resume?.lines.find(({ part }) => part === 'Summary')?.text).toBe(cleanSummary);
    const bullet = resume?.lines.find(({ part }) => part === 'Action');
    expect(bullet?.text).toBe(retry === draft ? fact : retry);
    expect(bullet?.factIds).toEqual(['f1']);
  },
);
