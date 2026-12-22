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
const nextAt = () => new Date(Date.UTC(2026, 11, 31, 2, 0, stamp++)).toISOString();
const act = <R>(change: ServerChange<R>, input: object) =>
  Effect.gen(function* () {
    const log = yield* EventLog2.EventLog;
    return yield* log.commit(org, `prep-r66:${stamp++}`, (tx) =>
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
            act(writeInterviewPrepServer, {
              id: item.id,
              allowFlagged: item.allowFlagged,
              at: nextAt(),
            }),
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
