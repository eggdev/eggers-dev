import { expect, test } from 'bun:test';

import * as Protocol2 from '@repo/sync/types/protocol';
import type { SyncMessage } from '@repo/sync/types/protocol';
import { Deferred, Effect, Fiber, Stream } from 'effect';
import type { Scope } from 'effect';
import { RpcClient } from 'effect/rpc';

import * as Socket from '@/test/socket';

const at = '2026-10-28T12:00:00.000Z';

const createSpace = (id: string) => ({
  id: `t-${id}`,
  command: 'access/create-space',
  input: { id, name: id, at },
});

/** The changes in one message. A Groups message holds none outside its backfill. */
const changesOf = (message: SyncMessage) =>
  message._tag === 'Deltas' ? message.deltas.flatMap((delta) => delta.changes) : [];

/** A short form of each message: the records it adds, or the loaded groups and the backfill. */
function summary(message: SyncMessage) {
  if (message._tag === 'Deltas') {
    return `deltas ${message.deltas.flatMap((delta) => delta.changes.map((change) => change.id)).join(',')}`;
  }
  const backfill = message.backfill.flatMap((delta) => delta.changes.map((change) => change.id));
  return message._tag === 'Page'
    ? `page ${message.group} backfill ${backfill.join(',')}`
    : `groups ${message.loaded.toSorted().join(',')} backfill ${backfill.join(',')}`;
}

test('two users get only the records of their groups, and a space loads once its user joins', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const url = yield* Socket.syncUrl;
      const asUser = <A, E>(
        userId: string,
        body: Effect.Effect<A, E, RpcClient.Protocol | Scope.Scope>,
      ) => body.pipe(Effect.scoped, Effect.provide(Socket.socketClient(url, userId)));
      const push = (userId: string, transaction: Protocol2.Transaction) =>
        asUser(
          userId,
          Effect.flatMap(RpcClient.make(Protocol2.SyncRpcs), (rpc) =>
            rpc.Push({ transactions: [transaction] }),
          ),
        );
      // User A makes a space before user B connects.
      yield* push('user-a', createSpace('design'));
      return yield* asUser(
        'user-b',
        Effect.gen(function* () {
          const rpc = yield* RpcClient.make(Protocol2.SyncRpcs);
          const connected = yield* Deferred.make<boolean>();
          const sawOps = yield* Deferred.make<boolean>();
          const sawJoin = yield* Deferred.make<boolean>();
          const reading = yield* rpc
            .Pull({ lastSyncId: 0, groups: ['space:general', 'space:design'] })
            .pipe(
              Stream.tap((message) =>
                Effect.gen(function* () {
                  yield* Deferred.succeed(connected, true);
                  const changes = changesOf(message);
                  if (changes.some((change) => change.id === 'ops')) {
                    yield* Deferred.succeed(sawOps, true);
                  }
                  if (changes.some((change) => change.model === 'Membership')) {
                    yield* Deferred.succeed(sawJoin, true);
                  }
                }),
              ),
              Stream.takeUntil(
                (message) => message._tag === 'Groups' && message.loaded.includes('space:design'),
              ),
              Stream.runCollect,
              Effect.forkChild,
            );
          // The first message comes after the subscription, so no later push can be missed.
          yield* Deferred.await(connected);
          // A second space of user A: B gets the space, and never A's membership of it.
          yield* push('user-a', createSpace('ops'));
          yield* Deferred.await(sawOps);
          const refused = yield* rpc.Load({ group: 'space:design' }).pipe(Effect.flip);
          yield* push('user-b', {
            id: 't-join',
            command: 'access/join-space',
            input: { spaceId: 'design', at },
          });
          // The membership change makes the server ask access again, so B may load design.
          yield* Deferred.await(sawJoin);
          yield* rpc.Load({ group: 'space:design' });
          const messages = yield* Fiber.join(reading).pipe(Effect.timeout('3 seconds'));
          return { refused, messages };
        }),
      );
    }).pipe(Effect.provide(Socket.testServer)),
  );
  expect(result.refused).toMatchObject({ _tag: 'GroupNotAllowed', group: 'space:design' });
  const summaries = result.messages.map(summary);
  // B loads its organization, its user group and the general space. It may not load design.
  // The first message holds the snapshot of those groups: the space record.
  expect(summaries[0]).toBe('groups org:org-test,space:general,user:user-b backfill design');
  // B sees each space and its own membership, never a membership of user A.
  const seen = result.messages.flatMap((message) =>
    (message._tag === 'Deltas' ? message.deltas : message.backfill).flatMap((delta) =>
      delta.changes.map((change) => change.id),
    ),
  );
  expect(seen).toContain('ops');
  expect(seen).toContain('design:user-b');
  expect(seen).not.toContain('design:user-a');
  expect(seen).not.toContain('ops:user-a');
  // After B joins, design loads. No record of the product lives in a space group, so its backfill is empty.
  expect(summaries.at(-1)).toBe(
    'groups org:org-test,space:design,space:general,user:user-b backfill ',
  );
});
