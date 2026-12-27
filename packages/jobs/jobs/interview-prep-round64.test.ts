import { expect, test } from 'bun:test';

import * as WriteInterviewPrep from '@repo/jobs/jobs/write-interview-prep';
import * as InterviewPrepBatch from '@repo/jobs/testing/interview-prep-batch';
import type { BatchPrepCase as PrepCase } from '@repo/jobs/testing/interview-prep-batch';
import * as Jobs2 from '@repo/jobs/testing/jobs';
import * as Model from '@repo/model/testing/model';
import * as JobRunnerServer from '@repo/sync/runtime/job-runner.server';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Effect } from 'effect';

const jobs = [WriteInterviewPrep.writeInterviewPrep];
const runJobs = JobRunnerServer.runDueJobs<JobServicesOf<typeof jobs>>(jobs);
const {
  assertBatchPrepRows,
  executeBatchCases,
  mkCase: mk,
  queueBatchModelAnswers,
  seedBatchBank,
} = InterviewPrepBatch;

const acmeBeta = 'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.';
const base = 'Reduce API latency and increase API throughput.';
const sNotMoreAbout = 'Latency is not more than about 28 ms at Acme.';
const sNotLessApx = 'Latency is not less than approximately 28 ms at Acme.';
const sGtEq = 'Latency is greater than or equal to 28 ms at Acme.';
const sExceeds = 'Latency exceeds 28 ms at Acme.';
const sApxEq = 'Latency is approximately equal to 28 ms at Acme.';
const sEst = 'Latency is estimated at 28 ms at Acme.';
const sCurSpace = 'Margin ≤−$ 12 at Acme.';
const sCurEuro = 'Margin ≤−€ 12 at Acme.';
const sExcEver =
  'I used to prefer public companies, but I avoid all companies with no exceptions ever allowed.';
const sExcToBe =
  'I used to prefer public companies, but I avoid all companies with no exceptions to be made.';
const sExcKeep =
  'I prefer early-stage companies, and I avoid all companies with no exceptions ever allowed for caregivers.';
const sLblColon = `${base} Track API latency — : ≲ 28 ms.`;
const sLblApx = `${base} Track API latency — approx. 28 ms.`;
const sLblPm = `${base} Track API latency — plus or minus 28 ms.`;

test('SQLite writeInterviewPrep enforces Round-64 approx bounds, currency signs, exclusions, operators, and labels', async () => {
  const cases: ReadonlyArray<PrepCase> = [
    mk('r64-nma-apx', sNotMoreAbout, 'Latency ≈ 28 ms at Acme.', false, 'F1'),
    mk('r64-nma-nla', sNotMoreAbout, 'Latency is not less than about 28 ms at Acme.', false, 'F1'),
    mk('r64-nma-ok', sNotMoreAbout, 'Latency <= ~ 28 ms at Acme.', true, 'F1'),
    mk('r64-nla-lt', sNotLessApx, 'Latency is less than about 28 ms at Acme.', false, 'F2'),
    mk('r64-gteq-ex', sGtEq, 'Latency 28 ms at Acme.', false, 'F3'),
    mk('r64-gteq-ok', sGtEq, 'Latency >= 28 ms at Acme.', true, 'F3'),
    mk('r64-exc-ex', sExceeds, 'Latency = 28 ms at Acme.', false, 'F4'),
    mk('r64-apxeq-ex', sApxEq, 'Latency is 28 ms at Acme.', false, 'F5'),
    mk('r64-est-ex', sEst, 'Latency 28 ms at Acme.', false, 'F6'),
    mk('r64-cur-sp', sCurSpace, 'Margin ≥−$ 12 at Acme.', false, 'F7'),
    mk('r64-cur-ok', sCurSpace, 'Margin <= -12 at Acme.', true, 'F7'),
    mk('r64-cur-eu', sCurEuro, 'Margin ≥−€ 12 at Acme.', false, 'F8'),
    mk('r64-ex-ever', sExcEver, 'I prefer public companies.', false, 'F9'),
    mk('r64-ex-tobe', sExcToBe, 'I prefer public companies.', false, 'F10'),
    mk('r64-ex-keep', sExcKeep, 'I prefer early-stage companies.', true, 'F11'),
    mk('r64-op-qne', acmeBeta, 'At Beta?!=my team and I cut latency to 28 ms.', false, 'F12'),
    mk('r64-op-qnee', acmeBeta, 'At Beta?!==my team and I cut latency to 28 ms.', false, 'F12'),
    mk('r64-op-ane', acmeBeta, 'At Beta@!=my team and I cut latency to 28 ms.', false, 'F12'),
    mk('r64-op-eneb', acmeBeta, 'At Beta!==!my team and I cut latency to 28 ms.', false, 'F12'),
    mk('r64-lbl-col', sLblColon, 'Increase API throughput and track API latency.', false, 'F13'),
    mk('r64-lbl-apx', sLblApx, 'Increase API throughput and track API latency.', false, 'F14'),
    mk('r64-lbl-pm', sLblPm, 'Increase API throughput and track API latency.', false, 'F15'),
  ];
  const seeded: ReadonlyArray<readonly [string, string, string]> = [
    ['01', 'Nma', sNotMoreAbout],
    ['02', 'Nla', sNotLessApx],
    ['03', 'GtEq', sGtEq],
    ['04', 'Exc', sExceeds],
    ['05', 'ApxEq', sApxEq],
    ['06', 'Est', sEst],
    ['07', 'CurS', sCurSpace],
    ['08', 'CurE', sCurEuro],
    ['09', 'ExEv', sExcEver],
    ['10', 'ExTb', sExcToBe],
    ['11', 'ExKp', sExcKeep],
    ['12', 'AB', acmeBeta],
    ['13', 'LblC', sLblColon],
    ['14', 'LblA', sLblApx],
    ['15', 'LblP', sLblPm],
  ];
  const model = Model.fakeModel();
  queueBatchModelAnswers(model, cases);

  const rows = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBatchBank(seeded);
      return yield* executeBatchCases(runJobs, 'r64', cases, { drainEach: true });
    }).pipe(Effect.provide(Jobs2.JobsTest(Jobs2.fakeBoards(), model.layer))),
  );

  expect(model.requests).toHaveLength(cases.length);
  assertBatchPrepRows(rows, cases);
});
