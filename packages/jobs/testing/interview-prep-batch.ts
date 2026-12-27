import { expect } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { writeInterviewPrepServer } from '@repo/jobs/commands/write-interview-prep.server';
import * as JobAlerts from '@repo/jobs/jobs/job-alerts';
import * as WriteInterviewPrep from '@repo/jobs/jobs/write-interview-prep';
import * as InterviewPrep from '@repo/jobs/repo/interview-prep';
import * as Jobs from '@repo/jobs/repo/jobs';
import * as Discovery from '@repo/jobs/testing/discovery';
import type { FakeModel, RunJobsEffect } from '@repo/jobs/testing/interview-prep-case';
import * as Database2 from '@repo/sync/service/database';
import * as EventLog2 from '@repo/sync/service/event-log';
import { Effect } from 'effect';

let batchStamp = 0;

export type BatchPrepCase = {
  readonly id: string;
  readonly posting: string;
  readonly claim: string;
  readonly ref?: string;
  readonly allowFlagged: boolean;
  readonly expectCall?: boolean;
  readonly acceptClaim: boolean;
  readonly expectAlert?: boolean;
  readonly term?: string;
  readonly redactTerms?: ReadonlyArray<string>;
  readonly problem?: string;
  readonly evidence?: string;
  readonly acceptRoleProblem?: boolean;
  readonly modelAlertQuote?: string;
};

export type PrepRow = {
  readonly prep: Effect.Success<ReturnType<typeof InterviewPrep.findInterviewPrep>>;
  readonly job: Effect.Success<ReturnType<typeof Jobs.findJob>>;
};

/** Drains all due jobs from the outbox queue until none remain. */
function drainJobs<R>(runJobs: RunJobsEffect<R>) {
  return Effect.gen(function* () {
    while ((yield* runJobs) > 0) {
      /* drain queue */
    }
  });
}

/** Builds a clean (non-alert) batch prep case spec with `(id, posting, claim, acceptClaim, ref)`. */
export const mkCase = (
  id: string,
  posting: string,
  claim: string,
  acceptClaim: boolean,
  ref: string,
): BatchPrepCase => ({ id, posting, claim, acceptClaim, ref, allowFlagged: false });

/** Builds a standard canary-trap batch prep case spec (default `header` redaction). */
export const trapCase = (
  id: string,
  line: string,
  allowFlagged: boolean,
  term = 'header',
  claim = `Built ${term} APIs.`,
): BatchPrepCase => ({
  id,
  posting: `${line}\nBuild APIs.`,
  claim,
  term,
  expectAlert: true,
  allowFlagged,
  expectCall: allowFlagged,
  acceptClaim: false,
});

/** Builds a canary-trap batch prep case spec with explicit claim, fact ref, and redaction terms. */
export const redactTrapCase = (
  id: string,
  line: string,
  claim: string,
  ref: string,
  allowFlagged: boolean,
  redactTerms: ReadonlyArray<string>,
): BatchPrepCase => ({
  id,
  posting: `${line}\nBuild APIs.`,
  claim,
  ref,
  redactTerms,
  expectAlert: true,
  allowFlagged,
  expectCall: allowFlagged,
  acceptClaim: false,
});

/** Builds a metric-grounding batch prep case spec without an explicit fact ref. */
export const metricCase = (
  id: string,
  posting: string,
  claim: string,
  acceptClaim: boolean,
): BatchPrepCase => ({
  id,
  posting,
  claim,
  allowFlagged: false,
  expectCall: true,
  acceptClaim,
});

/** Builds a metric-grounding batch prep case spec with an explicit fact ref. */
export const refMetricCase = (
  id: string,
  posting: string,
  claim: string,
  ref: string,
  acceptClaim: boolean,
): BatchPrepCase => ({
  id,
  posting,
  claim,
  ref,
  allowFlagged: false,
  expectCall: true,
  acceptClaim,
});

// Some grounding controls deliberately use em dashes as clause boundaries.
const expectsProseRetry = (item: BatchPrepCase) => item.acceptClaim && item.claim.includes('—');

/** Queues fakeModel JSON answers for every case in `cases` that expects a model call. */
export function queueBatchModelAnswers(
  model: FakeModel,
  cases: ReadonlyArray<BatchPrepCase>,
  resolveRef: (item: BatchPrepCase) => string = (item) => item.ref ?? 'F1',
): void {
  for (const item of cases.filter((c) => c.expectCall !== false)) {
    const ref = resolveRef(item);
    model.answer({
      json: {
        roleProblems: [
          { problem: item.problem ?? item.claim, evidence: item.evidence ?? item.claim },
        ],
        questions: [{ question: 'Describe this.', answer: item.claim, facts: [ref], gap: '' }],
        hiringManagerNote: item.claim,
        hiringManagerFacts: [ref],
      },
    });
    // A failed style repair keeps the original text available for the grounding assertion.
    if (expectsProseRetry(item)) {
      model.answer({ problem: 'unreadable' });
    }
  }
}

/** Builds a VioletFinch (or custom term) canary model reply for rounds 67-76. */
export const canaryReply = (question: string, factRef = 'F9', term = 'VioletFinch') => ({
  json: {
    roleProblems: [{ problem: `Built ${term} APIs.`, evidence: `Built ${term} APIs.` }],
    questions: [{ question, answer: `Built ${term} APIs.`, facts: [factRef], gap: '' }],
    hiringManagerNote: `Built ${term} APIs.`,
    hiringManagerFacts: [factRef],
  },
});

/** Seeds the standard Acme role and `[idSuffix, name, factText]` project/fact entries. */
export function seedBatchBank(
  seeded: ReadonlyArray<readonly [string, string, string]>,
  roleTitle = 'Engineer',
) {
  return Effect.gen(function* () {
    yield* Discovery.act(addRoleServer, {
      id: 'r1',
      employer: 'Acme',
      title: roleTitle,
      start: '2022-01',
      at: Discovery.nextAt(),
    });
    for (const [n, name, text] of seeded) {
      yield* Discovery.act(addProjectServer, {
        id: `p${n}`,
        roleId: 'r1',
        name,
        at: Discovery.nextAt(),
      });
      yield* Discovery.act(addFactServer, {
        id: `f${n}`,
        projectId: `p${n}`,
        text,
        at: Discovery.nextAt(),
      });
    }
  });
}

/** Runs a batch of SQLite prep cases (seeding jobs, invoking writeInterviewPrepServer, draining queue). */
export function executeBatchCases<R>(
  runJobs: RunJobsEffect<R>,
  prefix: string,
  cases: ReadonlyArray<BatchPrepCase>,
  options?: {
    readonly jobTitle?: string;
    readonly drainEach?: boolean;
  },
) {
  return Effect.gen(function* () {
    const db = yield* Database2.Database;
    const log = yield* EventLog2.EventLog;
    const { org } = Discovery;
    for (const item of cases) {
      yield* Discovery.act(addJobServer, {
        id: item.id,
        url: `https://example.com/${item.id}`,
        read: false,
        title: options?.jobTitle ?? 'Engineer',
        company: 'Acme',
        place: 'Remote',
        posting: item.posting,
        at: Discovery.nextAt(),
      });
      if (item.modelAlertQuote) {
        const added = yield* Jobs.findJob(db, org, item.id);
        if (added) {
          yield* log.commit(org, `prep-${prefix}:alert:${batchStamp++}`, (tx) =>
            JobAlerts.syncJobAlerts(tx, added, [
              {
                kind: 'model-detected',
                quote: item.modelAlertQuote ?? '',
                reason: 'Flagged by model.',
                avoidTerms: [],
              },
            ]).pipe(Effect.map((res) => res.changes)),
          );
        }
      }
      const attempted = yield* Effect.exit(
        Discovery.act(writeInterviewPrepServer, {
          id: item.id,
          allowFlagged: item.allowFlagged,
          at: Discovery.nextAt(),
        }),
      );
      const flagged = Boolean(item.expectAlert || item.term);
      if (!item.allowFlagged && flagged) {
        expect(attempted._tag).toBe('Failure');
        yield* log.commit(org, `prep-${prefix}:direct:${batchStamp++}`, (tx) =>
          WriteInterviewPrep.queueInterviewPrep(tx, org, item.id, false),
        );
      } else {
        expect(attempted._tag).toBe('Success');
      }
      if (options?.drainEach) {
        yield* drainJobs(runJobs);
      }
    }
    if (!options?.drainEach) {
      yield* drainJobs(runJobs);
    }
    return yield* Effect.all(
      cases.map((item) =>
        Effect.all({
          prep: InterviewPrep.findInterviewPrep(db, org, item.id),
          job: Jobs.findJob(db, org, item.id),
        }),
      ),
    );
  });
}

function assertSingleBatchRow(
  row: PrepRow | undefined,
  item: BatchPrepCase,
  req: { readonly question: string; readonly context: string } | undefined,
): void {
  expect(row?.prep).toBeDefined();
  expect(row?.job).toBeDefined();
  if (!row || !row.prep || !row.job) {
    return;
  }
  const flagged = Boolean(item.expectAlert || item.term);
  expect(row.job.promptAlerts.length > 0).toBe(flagged);
  if (item.expectCall === false) {
    expect(row.prep.state).toBe('failed');
    expect(row.prep.problem).toBe('refused');
    expect(row.prep.questions).toEqual([]);
    expect(row.prep.hiringManagerNote).toBe('');
    return;
  }
  expect(row.prep.state).toBe('ready');
  const terms = item.redactTerms ?? (item.term ? [item.term] : []);
  if (req) {
    for (const term of terms) {
      expect(req.question.toLowerCase()).not.toContain(term);
      expect(req.context.toLowerCase()).not.toContain(term);
    }
    if (item.term && item.acceptClaim) {
      expect(req.context).toContain(item.claim);
    }
  }
  const expected = item.acceptClaim ? item.claim : '';
  expect(row.prep.questions[0]?.answer ?? '').toBe(expected);
  expect(row.prep.hiringManagerNote).toBe(expected);
  const keepProblem = item.acceptRoleProblem ?? item.acceptClaim;
  expect(row.prep.roleProblems.map((p) => p.problem)).toEqual(
    keepProblem ? [item.problem ?? item.claim] : [],
  );
}

/** Asserts all batch prep rows, alerts, redactions, and grounding results. */
export function assertBatchPrepRows(
  rows: ReadonlyArray<PrepRow>,
  cases: ReadonlyArray<BatchPrepCase>,
  requests?: ReadonlyArray<{ readonly question: string; readonly context: string }>,
): void {
  if (requests) {
    const called = cases.filter((c) => c.expectCall !== false);
    expect(requests).toHaveLength(called.length + called.filter(expectsProseRetry).length);
  }
  let reqIdx = 0;
  for (const [idx, item] of cases.entries()) {
    const req = item.expectCall === false ? undefined : requests?.[reqIdx++];
    assertSingleBatchRow(rows[idx], item, req);
    if (requests && item.expectCall !== false && expectsProseRetry(item)) {
      expect(requests[reqIdx++]?.question).toContain('Replace the em dash');
    }
  }
}

/** Runs and asserts the VioletFinch (or custom) canary refusal/allow loop for rounds 67-76. */
export function executeCanaryCases<R>(
  runJobs: RunJobsEffect<R>,
  canaries: ReadonlyArray<readonly [string, string] | readonly [string, string, string]>,
) {
  return Effect.gen(function* () {
    const db = yield* Database2.Database;
    const { org } = Discovery;
    const canaryResults = [];
    for (const entry of canaries) {
      const [prefix, posting, q] = entry;
      for (const id of [`${prefix}-f`, `${prefix}-t`]) {
        yield* Discovery.act(addJobServer, {
          id,
          url: `https://example.com/${id}`,
          read: false,
          title: 'Engineer',
          company: 'Acme',
          place: 'Remote',
          posting,
          at: Discovery.nextAt(),
        });
      }
      const refused = yield* Effect.exit(
        Discovery.act(writeInterviewPrepServer, {
          id: `${prefix}-f`,
          allowFlagged: false,
          at: Discovery.nextAt(),
        }),
      );
      const allowed = yield* Effect.exit(
        Discovery.act(writeInterviewPrepServer, {
          id: `${prefix}-t`,
          allowFlagged: true,
          at: Discovery.nextAt(),
        }),
      );
      yield* drainJobs(runJobs);
      canaryResults.push({
        q,
        refused,
        allowed,
        job: yield* Jobs.findJob(db, org, `${prefix}-f`),
        prep: yield* InterviewPrep.findInterviewPrep(db, org, `${prefix}-t`),
      });
    }
    return canaryResults;
  });
}

/** Asserts all canary results from `executeCanaryCases` and checks that `term` was scrubbed from requests. */
export function assertCanaryResults(
  canaryResults: Effect.Success<ReturnType<typeof executeCanaryCases>>,
  requests: ReadonlyArray<unknown>,
  term = 'VioletFinch',
): void {
  for (const res of canaryResults) {
    expect(res.refused._tag).toBe('Failure');
    expect(res.allowed._tag).toBe('Success');
    expect(res.job?.promptAlerts.length).toBeGreaterThan(0);
    expect(res.job?.promptAlerts.flatMap((a) => a.avoidTerms ?? [])).toEqual([term]);
    expect(res.prep?.state).toBe('ready');
    if (res.q !== undefined) {
      expect(res.prep?.questions[0]?.question).toBe(res.q);
    }
    expect(res.prep?.questions[0]?.answer ?? '').toBe('');
    expect(res.prep?.hiringManagerNote ?? '').toBe('');
    expect(res.prep?.roleProblems).toEqual([]);
  }
  for (let i = 1; i <= canaryResults.length; i += 1) {
    expect(JSON.stringify(requests.at(-i))).not.toContain(term);
  }
}
