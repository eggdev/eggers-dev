import { expect, test } from 'bun:test';

import * as Define from '@repo/sync/contract/define';
import * as EngineGroups from '@repo/sync/contract/engine-groups';
import { job as jobDecl } from '@repo/sync/contract/job';
import * as ContractRecord from '@repo/sync/contract/record';
import * as Events from '@repo/sync/repo/events';
import * as Trim from '@repo/sync/repo/trim';
import * as Database2 from '@repo/sync/service/database';
import * as ServiceEventLog from '@repo/sync/service/event-log';
import * as SyncJobs from '@repo/sync/service/jobs';
import * as Database3 from '@repo/sync/testing/database';
import type { Change } from '@repo/sync/types/protocol';
import { Cause, Effect, Exit, Layer, PubSub } from 'effect';

/** A card of the organization, so each change of `Card` fits a declared record. */
const cardRecord = ContractRecord.record('Card', {
  fields: { id: 'string', title: 'string' },
  groups: [EngineGroups.organizationGroup.ofScope],
});
const cards = Define.defineContract('cards', { records: [cardRecord], commands: [], loads: [] });

const change = (id: string, groups: ReadonlyArray<string> = ['org:a']): Change => ({
  model: 'Card',
  id,
  action: 'upsert',
  data: { id, title: id },
  groups,
});

function run<A, E>(program: Effect.Effect<A, E, ServiceEventLog.EventLog>) {
  return Effect.runPromise(
    program.pipe(
      Effect.provide(
        ServiceEventLog.eventLog([cards]).pipe(Layer.provide(Database3.DatabaseTest())),
      ),
    ),
  );
}

test('each organization gets sync IDs that only increase', async () => {
  const ids = await run(
    Effect.gen(function* () {
      const log = yield* ServiceEventLog.EventLog;
      const first = yield* log.commit('org-a', 't1', () => Effect.succeed([change('a')]));
      const second = yield* log.commit('org-a', 't2', () => Effect.succeed([change('b')]));
      const other = yield* log.commit('org-b', 't3', () => Effect.succeed([change('c')]));
      return [first, second, other];
    }),
  );
  expect(ids).toEqual([1, 2, 1]);
});

test('a resent transaction applies once and returns its first sync ID', async () => {
  let writes = 0;
  const write = () =>
    Effect.sync(() => {
      writes += 1;
      return [change('a')];
    });
  const ids = await run(
    Effect.gen(function* () {
      const log = yield* ServiceEventLog.EventLog;
      return [yield* log.commit('org-a', 't1', write), yield* log.commit('org-a', 't1', write)];
    }),
  );
  expect(ids).toEqual([1, 1]);
  expect(writes).toBe(1);
});

test('a failed write leaves no event, and the next write gets the next ID', async () => {
  const ids = await run(
    Effect.gen(function* () {
      const log = yield* ServiceEventLog.EventLog;
      const failed = yield* log
        .commit('org-a', 't1', () => Effect.fail('refused'))
        .pipe(Effect.flip);
      const next = yield* log.commit('org-a', 't2', () => Effect.succeed([change('a')]));
      return [failed, next];
    }),
  );
  expect(ids).toEqual(['refused', 1]);
});

test('the head is the newest sync ID of an organization, or 0', async () => {
  const heads = await run(
    Effect.gen(function* () {
      const log = yield* ServiceEventLog.EventLog;
      const empty = yield* log.head('org-a');
      yield* log.commit('org-a', 't1', () => Effect.succeed([change('a')]));
      yield* log.commit('org-a', 't2', () => Effect.succeed([change('b')]));
      return [empty, yield* log.head('org-a'), yield* log.head('org-b')];
    }),
  );
  expect(heads).toEqual([0, 2, 0]);
});

test('an event stores the groups of its changes, and backlog queries match them', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const log = yield* ServiceEventLog.EventLog;
      const db = yield* Database2.Database;
      yield* log.commit('org-a', 't1', () =>
        Effect.succeed([change('a', ['space:x']), change('b', ['space:x', 'user:u'])]),
      );
      const events = yield* db<{ readonly groups: string }>`SELECT groups FROM sync_events`;
      return {
        events: events.map((row) => ({ groups: JSON.parse(row.groups) as string[] })),
      };
    }).pipe(
      Effect.provide(
        Layer.provideMerge(ServiceEventLog.eventLog([cards]), Database3.DatabaseTest()),
      ),
    ),
  );
  expect(result.events[0]?.groups.toSorted()).toEqual(['space:x', 'user:u']);
});

test('a change with no groups fails the commit, so no event reaches no one', async () => {
  const exit = await run(
    Effect.gen(function* () {
      const log = yield* ServiceEventLog.EventLog;
      return yield* log
        .commit('org-a', 't1', () => Effect.succeed([change('a', [])]))
        .pipe(Effect.exit);
    }),
  );
  expect(exit._tag).toBe('Failure');
});

test('a commit of a record that fits reaches a subscriber', async () => {
  const delta = await run(
    Effect.scoped(
      Effect.gen(function* () {
        const log = yield* ServiceEventLog.EventLog;
        const subscription = yield* log.subscribe('org-a');
        yield* log.commit('org-a', 't1', () => Effect.succeed([change('a')]));
        return yield* PubSub.take(subscription);
      }),
    ),
  );
  expect(delta).toEqual({ syncId: 1, transactionId: 't1', changes: [change('a')] });
});

test('a hand-built upsert with a field of the wrong kind fails, and appends nothing', async () => {
  const result = await run(
    Effect.gen(function* () {
      const log = yield* ServiceEventLog.EventLog;
      const exit = yield* log
        .commit('org-a', 't1', () =>
          Effect.succeed([{ ...change('a'), data: { id: 'a', title: 7 } }]),
        )
        .pipe(Effect.exit);
      return { exit, head: yield* log.head('org-a') };
    }),
  );
  expect(Exit.isFailure(result.exit)).toBe(true);
  const message = Exit.isFailure(result.exit) ? Cause.pretty(result.exit.cause) : '';
  expect(message).toContain('upsert of Card a');
  expect(message).toContain('title');
  expect(result.head).toBe(0);
});

test('a change that carries a field that its record does not declare fails, and appends nothing', async () => {
  const result = await run(
    Effect.gen(function* () {
      const log = yield* ServiceEventLog.EventLog;
      // A spread of a table row would carry such a column to each client of the group.
      const leaked = { id: 'a', title: 'a', passwordHash: 'secret' };
      const upsert = yield* log
        .commit('org-a', 't1', () => Effect.succeed([{ ...change('a'), data: leaked }]))
        .pipe(Effect.exit);
      const removal = yield* log
        .commit('org-a', 't2', () =>
          Effect.succeed([{ ...change('a'), action: 'delete' as const, data: leaked }]),
        )
        .pipe(Effect.exit);
      return { exits: [upsert, removal], head: yield* log.head('org-a') };
    }),
  );
  for (const exit of result.exits) {
    expect(Exit.isFailure(exit) ? Cause.pretty(exit.cause) : '').toContain(
      'The change of Card a carries passwordHash, which its record does not declare.',
    );
  }
  expect(result.head).toBe(0);
});

test('a commit of a model that no contract declares fails, and appends nothing', async () => {
  const result = await run(
    Effect.gen(function* () {
      const log = yield* ServiceEventLog.EventLog;
      const exit = yield* log
        .commit('org-a', 't1', () =>
          Effect.succeed([{ ...change('n1'), model: 'Note', data: { id: 'n1', text: 'Hi' } }]),
        )
        .pipe(Effect.exit);
      return { exit, head: yield* log.head('org-a') };
    }),
  );
  expect(Exit.isFailure(result.exit)).toBe(true);
  const message = Exit.isFailure(result.exit) ? Cause.pretty(result.exit.cause) : '';
  expect(message).toContain('Note n1');
  expect(message).toContain('no contract declares');
  expect(result.head).toBe(0);
});

test('a delete of a declared model commits', async () => {
  const ids = await run(
    Effect.gen(function* () {
      const log = yield* ServiceEventLog.EventLog;
      return [
        yield* log.commit('org-a', 't1', () => Effect.succeed([change('a')])),
        yield* log.commit('org-a', 't2', () =>
          Effect.succeed([
            { model: 'Card', id: 'a', action: 'delete', data: null, groups: ['org:a'] },
          ]),
        ),
      ];
    }),
  );
  expect(ids).toEqual([1, 2]);
});

function makeEnqueue(onRun: () => number) {
  return (tx: Database2.SqlDatabase) => {
    const n = onRun();
    return tx
      .unsafe(
        `INSERT INTO sync_jobs (id, organization_id, name, payload, status, attempts, run_at, created_at)
         VALUES (?, ?, ?, '{}', 'pending', 0, 1, 1)`,
        [`job-${n}`, 'org-a', 'jobs/check-apply'],
      )
      .pipe(Effect.as([] as const));
  };
}

test('an outbox-only transaction deduplicates retries and triggers committed once; true no-ops do neither', async () => {
  let commits = 0;
  let enqueuedWrites = 0;
  let noopWrites = 0;
  const dbLayer = Database3.DatabaseTest();
  const enqueue = makeEnqueue(() => {
    enqueuedWrites += 1;
    return enqueuedWrites;
  });
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const log = yield* ServiceEventLog.EventLog;
      const db = yield* Database2.Database;
      const first = yield* log.commit('org-a', 'outbox-1', enqueue);
      const second = yield* log.commit('org-a', 'outbox-1', enqueue);
      const noop = yield* log.commit('org-a', 'noop-1', () => {
        noopWrites += 1;
        return Effect.succeed([]);
      });
      const jobs = yield* db.unsafe<{ readonly count: unknown }>(
        'SELECT COUNT(*) AS count FROM sync_jobs',
      );
      const txRows = yield* db.unsafe<{ readonly transaction_id: unknown }>(
        'SELECT transaction_id FROM sync_transactions ORDER BY transaction_id',
      );
      return {
        first,
        second,
        noop,
        head: yield* log.head('org-a'),
        jobCount: Database2.asNumber(jobs[0]?.count),
        txIds: txRows.map((row) => Database2.asString(row.transaction_id)),
      };
    }).pipe(
      Effect.provide(
        ServiceEventLog.eventLog([cards], {
          committed: Effect.sync(() => {
            commits += 1;
          }),
        }).pipe(Layer.provide(dbLayer)),
      ),
      Effect.provide(dbLayer),
    ),
  );
  expect(result).toEqual({
    first: 0,
    second: 0,
    noop: 0,
    head: 0,
    jobCount: 1,
    txIds: ['outbox-1'],
  });
  expect(enqueuedWrites).toBe(1);
  expect(noopWrites).toBe(1);
  expect(commits).toBe(1);
});

const dummyJob = SyncJobs.defineJob(jobDecl('test/enqueue', { payload: {} }), () => Effect.void);

test('coalesced outbox enqueue persists its dedup receipt and replay with a new clock job ID does not double-enqueue', async () => {
  let commits = 0;
  let attempts = 0;
  const dbLayer = Database3.DatabaseTest();
  const enqueueAt = (forcedId: string) => (tx: Database2.SqlDatabase) =>
    Effect.gen(function* () {
      attempts += 1;
      const outbox = yield* SyncJobs.Outbox;
      yield* outbox.enqueue(tx, dummyJob, {}, { id: forcedId, organizationId: 'org-a' });
      return [] as const;
    });
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const log = yield* ServiceEventLog.EventLog;
      const db = yield* Database2.Database;
      yield* log.commit('org-a', 't1', enqueueAt('forced:1000'));
      yield* log.commit('org-a', 't2', enqueueAt('forced:1000'));
      const replay = yield* log.commit('org-a', 't2', enqueueAt('forced:1001'));
      const jobs = yield* db.unsafe<{ readonly id: unknown }>(
        'SELECT id FROM sync_jobs ORDER BY id',
      );
      return {
        replay,
        jobIds: jobs.map((row) => Database2.asString(row.id)),
      };
    }).pipe(
      Effect.provide(
        ServiceEventLog.eventLog([cards], {
          committed: Effect.sync(() => {
            commits += 1;
          }),
        }).pipe(Layer.provide(dbLayer)),
      ),
      Effect.provide(SyncJobs.OutboxLive),
      Effect.provide(dbLayer),
    ),
  );
  expect(result).toEqual({ replay: 0, jobIds: ['forced:1000'] });
  expect(attempts).toBe(2);
  expect(commits).toBe(1);
});

test('outbox-only receipt uses sentinel sync_id and never hijacks trimmed record provenance', async () => {
  const dbLayer = Database3.DatabaseTest();
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const log = yield* ServiceEventLog.EventLog;
      const db = yield* Database2.Database;
      yield* log.commit('org-a', 't1', () => Effect.succeed([change('a')]));
      yield* log.commit('org-a', 'outbox-1', (tx) =>
        SyncJobs.Outbox.pipe(
          Effect.flatMap((outbox) =>
            outbox.enqueue(tx, dummyJob, {}, { id: 'job-prov', organizationId: 'org-a' }),
          ),
          Effect.as([] as const),
        ),
      );
      yield* log.commit('org-a', 't2', () => Effect.succeed([change('b')]));
      yield* Trim.trimLog(db, new Date(Date.now() + 60_000));
      return yield* Events.findRecordCommit(db, 'org-a', 'Card', 'a');
    }).pipe(
      Effect.provide(ServiceEventLog.eventLog([cards]).pipe(Layer.provide(dbLayer))),
      Effect.provide(SyncJobs.OutboxLive),
      Effect.provide(dbLayer),
    ),
  );
  expect(result?.transactionId).toBe('t1');
});
