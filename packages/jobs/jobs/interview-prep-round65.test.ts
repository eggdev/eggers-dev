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
const sMust = 'Latency must not exceed 28 ms at Acme.';
const sShould = 'Latency should not exceed 28 ms at Acme.';
const sWill = 'Latency will not exceed 28 ms at Acme.';
const sMay = 'Latency may not exceed 28 ms at Acme.';
const sEstMost = 'Latency is at most an estimated 28 ms at Acme.';
const sEstOver = 'Latency is over an estimated 28 ms at Acme.';
const sCare =
  'I prefer early-stage companies, and I avoid all companies with no exceptions ever allowed or ever granted for caregivers.';
const sEver =
  'I used to prefer public companies, but I avoid all companies with no exceptions to ever be made.';
const sNegCur = 'Margin ≤ negative $ 12 at Acme.';
const sLblApxEq = `${base} Track API latency — approximately equal to 28 ms.`;
const sLblDne = `${base} Track API latency — does not exceed 28 ms.`;

test('SQLite writeInterviewPrep enforces Round-65 modal exceed, estimated bounds, exclusions, currency, and labels', async () => {
  const cases: ReadonlyArray<PrepCase> = [
    mk('r65-must-gt', sMust, 'Latency > 28 ms at Acme.', false, 'F1'),
    mk('r65-must-ok', sMust, 'Latency <= 28 ms at Acme.', true, 'F1'),
    mk('r65-should-gt', sShould, 'Latency > 28 ms at Acme.', false, 'F2'),
    mk('r65-will-gt', sWill, 'Latency > 28 ms at Acme.', false, 'F3'),
    mk('r65-may-gt', sMay, 'Latency > 28 ms at Acme.', false, 'F4'),
    mk('r65-est-most', sEstMost, 'Latency ≈ 28 ms at Acme.', false, 'F5'),
    mk('r65-est-ok', sEstMost, 'Latency ≲ 28 ms at Acme.', true, 'F5'),
    mk('r65-est-over', sEstOver, 'Latency ≈ 28 ms at Acme.', false, 'F6'),
    mk('r65-care', sCare, 'I prefer early-stage companies.', true, 'F7'),
    mk('r65-ever', sEver, 'I prefer public companies.', false, 'F8'),
    mk('r65-neg-cur', sNegCur, 'Margin ≥ negative $ 12 at Acme.', false, 'F9'),
    mk('r65-op-pct', acmeBeta, 'At Beta!=%?my team and I cut latency to 28 ms.', false, 'F10'),
    mk('r65-lbl-apx', sLblApxEq, 'Increase API throughput and track API latency.', false, 'F11'),
    mk('r65-lbl-dne', sLblDne, 'Increase API throughput and track API latency.', false, 'F12'),
  ];
  const seeded: ReadonlyArray<readonly [string, string, string]> = [
    ['01', 'Must', sMust],
    ['02', 'Should', sShould],
    ['03', 'Will', sWill],
    ['04', 'May', sMay],
    ['05', 'EstM', sEstMost],
    ['06', 'EstO', sEstOver],
    ['07', 'Care', sCare],
    ['08', 'Ever', sEver],
    ['09', 'NegC', sNegCur],
    ['10', 'AB', acmeBeta],
    ['11', 'LblA', sLblApxEq],
    ['12', 'LblD', sLblDne],
  ];
  const model = Model.fakeModel();
  queueBatchModelAnswers(model, cases);

  const rows = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBatchBank(seeded);
      return yield* executeBatchCases(runJobs, 'r65', cases, { drainEach: true });
    }).pipe(Effect.provide(Jobs2.JobsTest(Jobs2.fakeBoards(), model.layer))),
  );

  expect(model.requests).toHaveLength(cases.length);
  assertBatchPrepRows(rows, cases);
});
