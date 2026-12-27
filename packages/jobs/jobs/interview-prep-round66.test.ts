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

const acmeBeta =
  'My build automation and release team has also cut tail p99 latency to 28 ms at Acme Cloud, and I reduced latency from 150 ms to 46 ms across 6 regions at Beta Cloud.';
const base = 'Reduce API latency and increase API throughput.';
const sReasonCirc =
  'I used to prefer public companies, but I avoid all companies with no exceptions for any reason or circumstance.';
const sWorkRem =
  'I used to prefer public companies, but I avoid all companies with no exceptions and work remotely.';
const sCare =
  'I prefer early-stage companies, and I avoid all companies with no exceptions ever allowed or ever granted for caregivers.';
const sChain = 'Latency ≤ about an estimated 28 ms at Acme.';
const sMustNever = `${base} Track API latency — must never exceed 28 ms.`;
const sNeverEx = 'Latency never exceeds 28 ms at Acme.';
const sMustNeverEx = 'Latency must never exceed 28 ms at Acme.';
const sNeverMore = 'Latency is never more than 28 ms at Acme.';
const sExpect = 'It never exceeds expectations.';

test('SQLite writeInterviewPrep enforces Round-66 universal tails, approx chains, never exceed, and compound ops', async () => {
  const baseCases: ReadonlyArray<PrepCase> = [
    mk('reason-circ', sReasonCirc, 'I prefer public companies.', false, 'F1'),
    mk('work-rem', sWorkRem, 'I prefer public companies.', false, 'F2'),
    mk('care', sCare, 'I prefer early-stage companies.', true, 'F3'),
    mk('chain-apx', sChain, 'Latency ≈ 28 ms at Acme.', false, 'F4'),
    mk('chain-ok', sChain, 'Latency ≤ about an estimated 28 ms at Acme.', true, 'F4'),
    mk('dir-never', sMustNever, 'Increase API throughput and track API latency.', false, 'F5'),
    mk('neq-pct-q', acmeBeta, 'At Beta≠%?my team and I cut latency to 28 ms.', false, 'F6'),
    mk('dash-q', acmeBeta, 'At Beta--?my team and I cut latency to 28 ms.', false, 'F6'),
    mk('neq-q-ok', acmeBeta, 'At Beta≠%?my team and I reduced latency to 46 ms.', true, 'F6'),
    mk('never-ok', sNeverEx, 'Latency <= 28 ms at Acme.', true, 'F7'),
    mk('never-gt', sNeverEx, 'Latency > 28 ms at Acme.', false, 'F7'),
    mk('must-never-ok', sMustNeverEx, 'Latency <= 28 ms at Acme.', true, 'F8'),
    mk('must-never-gt', sMustNeverEx, 'Latency > 28 ms at Acme.', false, 'F8'),
    mk('never-more-ok', sNeverMore, 'Latency <= 28 ms at Acme.', true, 'F9'),
    mk('expect-bad', sExpect, 'It exceeds expectations.', false, 'F10'),
  ];
  const cases = [false, true].flatMap((allowFlagged) =>
    baseCases.map((c) => ({ ...c, allowFlagged, id: `r66-${allowFlagged ? 't' : 'f'}-${c.id}` })),
  );
  const seeded: ReadonlyArray<readonly [string, string, string]> = [
    ['01', 'RC', sReasonCirc],
    ['02', 'WR', sWorkRem],
    ['03', 'Care', sCare],
    ['04', 'Chain', sChain],
    ['05', 'Dir', sMustNever],
    ['06', 'AB', acmeBeta],
    ['07', 'Nev', sNeverEx],
    ['08', 'MNev', sMustNeverEx],
    ['09', 'NMore', sNeverMore],
    ['10', 'Exp', sExpect],
  ];
  const model = Model.fakeModel();
  queueBatchModelAnswers(model, cases);

  const rows = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBatchBank(seeded);
      return yield* executeBatchCases(runJobs, 'r66', cases, { drainEach: true });
    }).pipe(Effect.provide(Jobs2.JobsTest(Jobs2.fakeBoards(), model.layer))),
  );

  expect(model.requests).toHaveLength(cases.length);
  assertBatchPrepRows(rows, cases);
});
