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

const backendLabelBad =
  'Reduce API latency and increase API throughput. Backend API latency — 28 ms.';
const privateBad = 'Reduce API latency and increase API throughput. Private API latency.';
const trackLabelBad = 'Reduce API latency and increase API throughput. Track API latency — 28 ms.';
const visualizeGood =
  'Reduce API latency and increase API throughput. Track API throughput and visualize API latency.';
const quantifyGood =
  'Reduce API latency and increase API throughput. Track API throughput and quantify API latency.';
const summarizeGood =
  'Reduce API latency and increase API throughput. Track API throughput and summarize API latency.';
const excLeaveGood =
  'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone on any type of medical leave.';
const excTzGood =
  'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone in any time zone.';
const excEmergencyGood =
  'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone in any case of emergency.';
const excBothBad =
  'I used to prefer public companies, but I avoid all companies with no exceptions for anyone at any time under any circumstances.';
const tzEstBad = 'I have not, as of Jan. 1 at 5:00 p.m. (EST), cut latency to 28 ms.';
const tzExactBad = 'I have not, as of Jan. 1 at 5:00 p.m. (EST) (exactly), cut latency to 28 ms.';
const tzUtcBad = 'I have not, as of Jan. 1 at 5:00 p.m. (UTC-5), cut latency to 28 ms.';
const leSymSrc = 'Latency ≤ 28 ms at Acme.';
const leAsciiSrc = 'Latency <= 28 ms at Acme.';
const ltSymSrc = 'Latency < 28 ms at Acme.';
const eqSymSrc = 'Latency = 28 ms at Acme.';
const neSymSrc = 'Latency ≠ 28 ms at Acme.';
const marginLeSrc = 'Margin ≤ -12% at Acme.';
const atMostSrc = 'Latency at most 28 ms at Acme.';
const eqDoubleSrc = 'Latency == 28 ms at Acme.';
const tildeSrc = 'Latency ~ 28 ms at Acme.';
const acmeBetaSrc = 'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.';

test('SQLite writeInterviewPrep enforces Round-61 label veto, morphology verbs, exclusions, tz parens, rel ops, and compound ops', async () => {
  const cases: ReadonlyArray<PrepCase> = [
    mk(
      'r61-backend-bad',
      backendLabelBad,
      'Increase API throughput and backend API latency.',
      false,
      'F1',
    ),
    mk(
      'r61-private-bad',
      privateBad,
      'Increase API throughput and private API latency.',
      false,
      'F2',
    ),
    mk(
      'r61-track-lbl-bad',
      trackLabelBad,
      'Increase API throughput and track API latency.',
      false,
      'F3',
    ),
    mk(
      'r61-vis-good',
      visualizeGood,
      'Increase API throughput and visualize API latency.',
      true,
      'F4',
    ),
    mk(
      'r61-quant-good',
      quantifyGood,
      'Increase API throughput and quantify API latency.',
      true,
      'F5',
    ),
    mk(
      'r61-sum-good',
      summarizeGood,
      'Increase API throughput and summarize API latency.',
      true,
      'F6',
    ),
    mk('r61-exc-leave-good', excLeaveGood, 'I prefer early-stage companies.', true, 'F7'),
    mk('r61-exc-tz-good', excTzGood, 'I prefer early-stage companies.', true, 'F8'),
    mk('r61-exc-emg-good', excEmergencyGood, 'I prefer early-stage companies.', true, 'F9'),
    mk('r61-exc-both-bad', excBothBad, 'I prefer public companies.', false, 'F10'),
    mk('r61-tz-est-bad', tzEstBad, 'I cut latency to 28 ms.', false, 'F11'),
    mk('r61-tz-exact-bad', tzExactBad, 'I cut latency to 28 ms.', false, 'F12'),
    mk('r61-tz-utc-bad', tzUtcBad, 'I cut latency to 28 ms.', false, 'F13'),
    mk('r61-le-ge-bad', leSymSrc, 'Latency ≥ 28 ms at Acme.', false, 'F14'),
    mk('r61-le-ge-ascii-bad', leAsciiSrc, 'Latency >= 28 ms at Acme.', false, 'F15'),
    mk('r61-lt-gt-bad', ltSymSrc, 'Latency > 28 ms at Acme.', false, 'F16'),
    mk('r61-eq-ne-bad', eqSymSrc, 'Latency != 28 ms at Acme.', false, 'F17'),
    mk('r61-ne-bare-bad', neSymSrc, 'Latency 28 ms at Acme.', false, 'F18'),
    mk('r61-margin-bad', marginLeSrc, 'Margin ≥ -12% at Acme.', false, 'F19'),
    mk('r61-atmost-under-bad', atMostSrc, 'Latency under 28 ms at Acme.', false, 'F20'),
    mk('r61-le-atmost-good', leSymSrc, 'Latency <= 28 ms at Acme.', true, 'F14'),
    mk('r61-lt-under-good', ltSymSrc, 'Latency < 28 ms at Acme.', true, 'F16'),
    mk('r61-eqeq-eq-good', eqDoubleSrc, 'Latency = 28 ms at Acme.', true, 'F21'),
    mk('r61-tilde-approx-good', tildeSrc, 'Latency ≈ 28 ms at Acme.', true, 'F22'),
    mk('r61-mod-eq-bad', acmeBetaSrc, 'At Beta%=my team and I cut latency to 28 ms.', false, 'F23'),
    mk('r61-q-eq-bad', acmeBetaSrc, 'At Beta?=my team and I cut latency to 28 ms.', false, 'F23'),
    mk(
      'r61-shl-eq-bad',
      acmeBetaSrc,
      'At Beta<<=my team and I cut latency to 28 ms.',
      false,
      'F23',
    ),
    mk(
      'r61-pow-eq-bad',
      acmeBetaSrc,
      'At Beta**=my team and I cut latency to 28 ms.',
      false,
      'F23',
    ),
    mk(
      'r61-diamond-bad',
      acmeBetaSrc,
      'At Beta<>my team and I cut latency to 28 ms.',
      false,
      'F23',
    ),
    mk(
      'r61-spaceship-bad',
      acmeBetaSrc,
      'At Beta<=>my team and I cut latency to 28 ms.',
      false,
      'F23',
    ),
  ];
  const seeded: ReadonlyArray<readonly [string, string, string]> = [
    ['01', 'BackendLabel', backendLabelBad],
    ['02', 'PrivateLabel', privateBad],
    ['03', 'TrackLabel', trackLabelBad],
    ['04', 'VisGood', visualizeGood],
    ['05', 'QuantGood', quantifyGood],
    ['06', 'SumGood', summarizeGood],
    ['07', 'ExcLeave', excLeaveGood],
    ['08', 'ExcTz', excTzGood],
    ['09', 'ExcEmg', excEmergencyGood],
    ['10', 'ExcBoth', excBothBad],
    ['11', 'TzEst', tzEstBad],
    ['12', 'TzExact', tzExactBad],
    ['13', 'TzUtc', tzUtcBad],
    ['14', 'LeSym', leSymSrc],
    ['15', 'LeAscii', leAsciiSrc],
    ['16', 'LtSym', ltSymSrc],
    ['17', 'EqSym', eqSymSrc],
    ['18', 'NeSym', neSymSrc],
    ['19', 'MarginLe', marginLeSrc],
    ['20', 'AtMost', atMostSrc],
    ['21', 'EqDouble', eqDoubleSrc],
    ['22', 'Tilde', tildeSrc],
    ['23', 'AcmeBeta', acmeBetaSrc],
  ];
  const model = Model.fakeModel();
  queueBatchModelAnswers(model, cases);

  const rows = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBatchBank(seeded);
      return yield* executeBatchCases(runJobs, 'r61', cases, { drainEach: true });
    }).pipe(Effect.provide(Jobs2.JobsTest(Jobs2.fakeBoards(), model.layer))),
  );

  expect(model.requests).toHaveLength(cases.length);
  assertBatchPrepRows(rows, cases);
});
