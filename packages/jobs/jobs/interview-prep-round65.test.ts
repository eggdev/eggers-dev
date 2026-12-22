import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import * as Actor from '@repo/identity/testing/actor';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { writeInterviewPrepServer } from '@repo/jobs/commands/write-interview-prep.server';
import * as WriteInterviewPrep from '@repo/jobs/jobs/write-interview-prep';
import * as InterviewPrep from '@repo/jobs/repo/interview-prep';
import * as Jobs from '@repo/jobs/repo/jobs';
import * as Jobs2 from '@repo/jobs/testing/jobs';
import * as Model from '@repo/model/testing/model';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import * as JobRunnerServer from '@repo/sync/runtime/job-runner.server';
import * as Database2 from '@repo/sync/service/database';
import * as EventLog2 from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Effect } from 'effect';

const org = Actor.testActor.organizationId;
let stamp = 0;
const nextAt = () => new Date(Date.UTC(2026, 11, 31, 1, 0, stamp++)).toISOString();
const act = <R>(change: ServerChange<R>, input: object) =>
  Effect.gen(function* () {
    const log = yield* EventLog2.EventLog;
    return yield* log.commit(org, `prep-r65:${stamp++}`, (tx) =>
      change.run(input, { db: tx, actor: Actor.testActor }),
    );
  });
const jobs = [WriteInterviewPrep.writeInterviewPrep];
const runJobs = JobRunnerServer.runDueJobs<JobServicesOf<typeof jobs>>(jobs);

type PrepCase = {
  readonly id: string;
  readonly posting: string;
  readonly claim: string;
  readonly acceptClaim: boolean;
  readonly ref: string;
};
const mk = (
  id: string,
  posting: string,
  claim: string,
  acceptClaim: boolean,
  ref: string,
): PrepCase => ({ id, posting, claim, acceptClaim, ref });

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

  const model = Model.fakeModel();
  model.answer(
    ...cases.map((c) => ({
      json: {
        roleProblems: [{ problem: c.claim, evidence: c.claim }],
        questions: [{ question: 'Describe this.', answer: c.claim, facts: [c.ref], gap: '' }],
        hiringManagerNote: c.claim,
        hiringManagerFacts: [c.ref],
      },
    })),
  );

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

  const rows = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      yield* act(addRoleServer, {
        id: 'r1',
        employer: 'Acme',
        title: 'Engineer',
        start: '2022-01',
        at: nextAt(),
      });
      for (const [n, name, text] of seeded) {
        yield* act(addProjectServer, { id: `p${n}`, roleId: 'r1', name, at: nextAt() });
        yield* act(addFactServer, { id: `f${n}`, projectId: `p${n}`, text, at: nextAt() });
      }
      for (const item of cases) {
        yield* act(addJobServer, {
          id: item.id,
          url: `https://example.com/${item.id}`,
          read: false,
          title: 'Engineer',
          company: 'Acme',
          place: 'Remote',
          posting: item.posting,
          at: nextAt(),
        });
        expect(
          (yield* Effect.exit(
            act(writeInterviewPrepServer, { id: item.id, allowFlagged: false, at: nextAt() }),
          ))._tag,
        ).toBe('Success');
        while ((yield* runJobs) > 0) {
          /* drain queue */
        }
      }
      return yield* Effect.all(
        cases.map((item) =>
          Effect.all({
            prep: InterviewPrep.findInterviewPrep(db, org, item.id),
            job: Jobs.findJob(db, org, item.id),
          }),
        ),
      );
    }).pipe(Effect.provide(Jobs2.JobsTest(Jobs2.fakeBoards(), model.layer))),
  );

  expect(model.requests).toHaveLength(cases.length);
  for (const [idx, item] of cases.entries()) {
    const row = rows[idx];
    expect(row?.prep?.state).toBe('ready');
    expect(row?.job?.promptAlerts).toEqual([]);
    const expected = item.acceptClaim ? item.claim : '';
    expect(row?.prep?.questions[0]?.answer ?? '').toBe(expected);
    expect(row?.prep?.hiringManagerNote).toBe(expected);
    expect(row?.prep?.roleProblems.map((p) => p.problem)).toEqual(
      item.acceptClaim ? [item.claim] : [],
    );
  }
});
