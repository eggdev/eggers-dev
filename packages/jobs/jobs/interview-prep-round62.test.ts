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
const sMarginLe = 'Margin ≤-12% at Acme.';
const sMarginEq = 'Margin =-12% at Acme.';
const sLatLt = 'Latency < 28 ms at Acme.';
const sLatEq = 'Latency = 28 ms at Acme.';
const sNoMore = 'Latency no more than 28 ms at Acme.';
const sNoLess = 'Latency no less than 28 ms at Acme.';
const sExcWhat =
  'I used to prefer public companies, but I avoid all companies with no exceptions for anyone at any time under any circumstances whatsoever.';
const sExcMed =
  'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone in any medical emergency situation.';
const sLblLe = `${base} Track API latency — ≤ 28 ms.`;
const sLblColon = `${base} Track API latency: 28 ms.`;
const sSpotify = `${base} Spotify API latency.`;
const sAnalyze = `${base} Track API throughput and analyze API latency.`;
const sAnalyse = `${base} Track API throughput and analyse API latency.`;
const sCompute = `${base} Track API throughput and compute API latency.`;
const sChain6 =
  'I have not, as of Jan. 1, 2026, at 5:00 p.m. (EST), exactly, today, so far, cut latency to 28 ms.';
const sParen5s = 'I have not, as of Jan. 1 at 5:00 p.m. (5 s), cut latency to 28 ms.';
const sParenEst5s = 'I have not, as of Jan. 1 at 5:00 p.m. (EST, 5 s), cut latency to 28 ms.';

test('SQLite writeInterviewPrep enforces Round-62 signed rels, exclusions, labels, ops, verbs, parens, and no-more-than', async () => {
  const cases: ReadonlyArray<PrepCase> = [
    mk('r62-margin-le', sMarginLe, 'Margin ≥-12% at Acme.', false, 'F1'),
    mk('r62-margin-eq', sMarginEq, 'Margin !=-12% at Acme.', false, 'F2'),
    mk('r62-lt-bare', sLatLt, 'Latency 28 ms at Acme.', false, 'F3'),
    mk('r62-eq-strictne', sLatEq, 'Latency !== 28 ms at Acme.', false, 'F4'),
    mk('r62-nomore-good', sNoMore, 'Latency <= 28 ms at Acme.', true, 'F5'),
    mk('r62-noless-good', sNoLess, 'Latency >= 28 ms at Acme.', true, 'F6'),
    mk('r62-exc-what', sExcWhat, 'I prefer public companies.', false, 'F7'),
    mk('r62-exc-med', sExcMed, 'I prefer early-stage companies.', true, 'F8'),
    mk('r62-lbl-le', sLblLe, 'Increase API throughput and track API latency.', false, 'F9'),
    mk(
      'r62-lbl-colon',
      sLblColon,
      'Increase API throughput and track API latency: 28 ms.',
      false,
      'F10',
    ),
    mk('r62-spotify', sSpotify, 'Increase API throughput and spotify API latency.', false, 'F11'),
    mk('r62-analyze', sAnalyze, 'Increase API throughput and analyze API latency.', true, 'F12'),
    mk('r62-analyse', sAnalyse, 'Increase API throughput and analyse API latency.', true, 'F13'),
    mk('r62-compute', sCompute, 'Increase API throughput and compute API latency.', true, 'F14'),
    mk('r62-op-eq', acmeBeta, 'At Beta=my team and I cut latency to 28 ms.', false, 'F15'),
    mk('r62-op-at', acmeBeta, 'At Beta@=my team and I cut latency to 28 ms.', false, 'F15'),
    mk('r62-op-pow', acmeBeta, 'At Beta**my team and I cut latency to 28 ms.', false, 'F15'),
    mk('r62-op-qqq', acmeBeta, 'At Beta???=my team and I cut latency to 28 ms.', false, 'F15'),
    mk('r62-chain6', sChain6, 'I cut latency to 28 ms.', false, 'F16'),
    mk('r62-paren-5s', sParen5s, 'I cut latency to 28 ms.', true, 'F17'),
    mk('r62-paren-est5s', sParenEst5s, 'I cut latency to 28 ms.', true, 'F18'),
  ];
  const seeded: ReadonlyArray<readonly [string, string, string]> = [
    ['01', 'MLe', sMarginLe],
    ['02', 'MEq', sMarginEq],
    ['03', 'LLt', sLatLt],
    ['04', 'LEq', sLatEq],
    ['05', 'NMore', sNoMore],
    ['06', 'NLess', sNoLess],
    ['07', 'EWhat', sExcWhat],
    ['08', 'EMed', sExcMed],
    ['09', 'LblLe', sLblLe],
    ['10', 'LblCol', sLblColon],
    ['11', 'Spot', sSpotify],
    ['12', 'Anz', sAnalyze],
    ['13', 'Ans', sAnalyse],
    ['14', 'Cmp', sCompute],
    ['15', 'AB', acmeBeta],
    ['16', 'C6', sChain6],
    ['17', 'P5s', sParen5s],
    ['18', 'PE5s', sParenEst5s],
  ];
  const model = Model.fakeModel();
  queueBatchModelAnswers(model, cases);

  const rows = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBatchBank(seeded);
      return yield* executeBatchCases(runJobs, 'r62', cases, { drainEach: true });
    }).pipe(Effect.provide(Jobs2.JobsTest(Jobs2.fakeBoards(), model.layer))),
  );

  expect(model.requests).toHaveLength(cases.length);
  assertBatchPrepRows(rows, cases);
});
