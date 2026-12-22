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
const nextAt = () => new Date(Date.UTC(2026, 11, 29, 1, 0, stamp++)).toISOString();
const act = <R>(change: ServerChange<R>, input: object) =>
  Effect.gen(function* () {
    const log = yield* EventLog2.EventLog;
    return yield* log.commit(org, `prep-r63:${stamp++}`, (tx) =>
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
): PrepCase => ({
  id,
  posting,
  claim,
  acceptClaim,
  ref,
});

const acmeBeta = 'My team cut latency to 28 ms at Acme. I cut latency to 46 ms at Beta.';
const base = 'Reduce API latency and increase API throughput.';
const sExcAllow =
  'I used to prefer public companies, but I avoid all companies with no exceptions allowed.';
const sExcTime =
  'I used to prefer public companies, but I avoid all companies for anyone at any point in time.';
const sExcMed =
  'I prefer early-stage companies, and I avoid all companies with no exceptions for anyone in any time zone.';
const sUmLe = 'Margin ≤−12% at Acme.';
const sUmNe = 'Margin ≢−$12 at Acme.';
const sGt = 'Latency greater than 28 ms at Acme.';
const sApprox = 'Latency approx. 28 ms at Acme.';
const sPm = 'Latency plus or minus 28 ms at Acme.';
const sIsNotMore = 'Latency is not more than 28 ms at Acme.';
const sIsNotLess = 'Latency is not less than 28 ms at Acme.';
const sLblApprox = `${base} Track API latency — ≲ 28 ms.`;
const sLblWithin = `${base} Track API latency — within 28 ms.`;
const sTrace = `${base} I monitor API throughput and trace API latency.`;
const sRand = `${base} I monitor API throughput and randomise API latency.`;
const sBareRec = `${base} Record API latency.`;

test('SQLite writeInterviewPrep enforces Round-63 exclusions, bounds, operators, labels, neutral verbs, and copular comparatives', async () => {
  const cases: ReadonlyArray<PrepCase> = [
    mk('r63-exc-allow', sExcAllow, 'I prefer public companies.', false, 'F1'),
    mk('r63-exc-time', sExcTime, 'I prefer public companies.', false, 'F2'),
    mk('r63-exc-med', sExcMed, 'I prefer early-stage companies.', true, 'F3'),
    mk('r63-um-le', sUmLe, 'Margin ≥−12% at Acme.', false, 'F4'),
    mk('r63-um-ne', sUmNe, 'Margin ≥−$12 at Acme.', false, 'F5'),
    mk('r63-gt-exact', sGt, 'Latency 28 ms at Acme.', false, 'F6'),
    mk('r63-gt-sym', sGt, 'Latency > 28 ms at Acme.', true, 'F6'),
    mk('r63-apx-exact', sApprox, 'Latency 28 ms at Acme.', false, 'F7'),
    mk('r63-apx-sym', sApprox, 'Latency ≈ 28 ms at Acme.', true, 'F7'),
    mk('r63-pm-exact', sPm, 'Latency 28 ms at Acme.', false, 'F8'),
    mk('r63-pm-sym', sPm, 'Latency ± 28 ms at Acme.', true, 'F8'),
    mk('r63-notmore-le', sIsNotMore, 'Latency <= 28 ms at Acme.', true, 'F9'),
    mk('r63-notless-ge', sIsNotLess, 'Latency >= 28 ms at Acme.', true, 'F10'),
    mk('r63-op-atee', acmeBeta, 'At Beta@==my team and I cut latency to 28 ms.', false, 'F11'),
    mk('r63-op-neee', acmeBeta, 'At Beta!===my team and I cut latency to 28 ms.', false, 'F11'),
    mk('r63-op-powee', acmeBeta, 'At Beta**==my team and I cut latency to 28 ms.', false, 'F11'),
    mk('r63-lbl-apx', sLblApprox, 'Increase API throughput and track API latency.', false, 'F12'),
    mk('r63-lbl-win', sLblWithin, 'Increase API throughput and track API latency.', false, 'F13'),
    mk('r63-trace', sTrace, 'Increase API throughput and trace API latency.', true, 'F14'),
    mk('r63-rand', sRand, 'Increase API throughput and randomise API latency.', true, 'F15'),
    mk('r63-bare-rec', sBareRec, 'Increase API throughput and record API latency.', false, 'F16'),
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
    ['01', 'ExcA', sExcAllow],
    ['02', 'ExcT', sExcTime],
    ['03', 'ExcM', sExcMed],
    ['04', 'UmLe', sUmLe],
    ['05', 'UmNe', sUmNe],
    ['06', 'Gt', sGt],
    ['07', 'Apx', sApprox],
    ['08', 'Pm', sPm],
    ['09', 'NMore', sIsNotMore],
    ['10', 'NLess', sIsNotLess],
    ['11', 'AB', acmeBeta],
    ['12', 'LblA', sLblApprox],
    ['13', 'LblW', sLblWithin],
    ['14', 'Tr', sTrace],
    ['15', 'Rnd', sRand],
    ['16', 'Rec', sBareRec],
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
