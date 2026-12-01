import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import nodePath from 'node:path';

import { SyncRpcs } from '@repo/sync/types/protocol';
import { Effect, Fiber, Layer, Schedule, Stream } from 'effect';
import { RpcClient, RpcSerialization } from 'effect/rpc';
import { Socket } from 'effect/socket';

/**
 * The integration strategy of the spike: `bun test` starts `wrangler dev` on
 * the real workerd, and talks to it over HTTP and a WebSocket. The client is
 * built as `packages/sync/runtime/transport.ts` builds it.
 */
const port = 8700 + Math.floor(Math.random() * 90);
const base = `http://127.0.0.1:${port}`;
const state = mkdtempSync(nodePath.join(tmpdir(), 'spike-do-'));
let wrangler: ReturnType<typeof Bun.spawn> | undefined;

beforeAll(async () => {
  wrangler = Bun.spawn(
    ['bunx', 'wrangler', 'dev', '--port', String(port), '--ip', '127.0.0.1', '--persist-to', state],
    {
      cwd: nodePath.join(import.meta.dirname, '..'),
      env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' },
      stdout: 'ignore',
      stderr: 'ignore',
    },
  );
  for (let tries = 0; tries < 120; tries += 1) {
    const up = await fetch(`${base}/health`).then(
      (response) => response.ok,
      () => false,
    );
    if (up) {
      return;
    }
    await Bun.sleep(250);
  }
  throw new Error('wrangler dev did not start.');
}, 60_000);

afterAll(() => {
  wrangler?.kill();
  rmSync(state, { recursive: true, force: true });
});

const post = (path: string) => fetch(`${base}${path}`, { method: 'POST' });
const debug = () =>
  fetch(`${base}/debug`).then(
    (response) =>
      response.json() as Promise<{ build: number; open: number; awake: number; alarm: number }>,
  );

/** One client of the sync socket: what it saw, and each socket it opened and the code that closed it. */
function connect() {
  const seen: Array<string> = [];
  const actors: Array<string> = [];
  const closes: Array<number> = [];
  let opened = 0;
  let last = 0;
  const watched = Layer.succeed(Socket.WebSocketConstructor)((url, options) => {
    const protocols = typeof options === 'string' || Array.isArray(options) ? options : undefined;
    const socket = new WebSocket(url, protocols);
    opened += 1;
    socket.addEventListener('close', (event) => closes.push(event.code));
    return socket;
  });
  const protocol = RpcClient.layerProtocolSocket({ retryTransientErrors: true }).pipe(
    Layer.provide(Socket.layerWebSocket(`${base.replace('http', 'ws')}/sync`)),
    Layer.provide(watched),
    Layer.provide(RpcSerialization.layerJson),
  );
  let push: (id: string, title: string) => Promise<unknown> = () => Promise.resolve();
  const ready = Promise.withResolvers<void>();
  const fiber = Effect.runFork(
    Effect.gen(function* () {
      const client = yield* RpcClient.make(SyncRpcs);
      push = (id, title) =>
        Effect.runPromise(
          client
            .Push({ transactions: [{ id, command: 'note', input: title }] })
            .pipe(Effect.retry(Schedule.spaced('200 millis'))),
        );
      ready.resolve();
      // As the engine does: a pull that ends pulls again from the last sync ID that the client holds.
      yield* Effect.suspend(() =>
        client.Pull({ lastSyncId: last, groups: [], pages: true }).pipe(
          Stream.runForEach((message) =>
            Effect.sync(() => {
              if (message._tag === 'Groups' && message.actor) {
                actors.push(message.actor.userId);
              }
              if (message._tag === 'Deltas') {
                for (const delta of message.deltas) {
                  last = Math.max(last, delta.syncId);
                  seen.push(delta.transactionId ?? '');
                }
              }
            }),
          ),
        ),
      ).pipe(
        Effect.catchCause(() => Effect.void),
        Effect.repeat(Schedule.spaced('200 millis')),
      );
    }).pipe(Effect.scoped, Effect.provide(protocol)),
  );
  return {
    seen,
    actors,
    closes,
    opened: () => opened,
    push: async (id: string, title: string) => {
      await ready.promise;
      return push(id, title);
    },
    stop: () => Effect.runPromise(Fiber.interrupt(fiber)),
  };
}

async function until(holds: () => boolean, what: string, limit = 10_000) {
  const end = Date.now() + limit;
  while (!holds()) {
    if (Date.now() > end) {
      throw new Error(`Timed out: ${what}`);
    }
    await Bun.sleep(25);
  }
}

test('HTTP in the Durable Object: a transaction commits, and a failed one rolls back', async () => {
  expect(await (await post('/notes?id=h1&title=one')).json()).toEqual({ syncId: 1 });
  const failed = await post('/notes?id=h2&title=two&fail=1');
  expect(failed.status).toBe(409);
  expect(await (await post('/notes?id=h3&title=three')).json()).toEqual({ syncId: 2 });
  const deltas = (await (await fetch(`${base}/notes`)).json()) as Array<{ transactionId: string }>;
  expect(deltas.map((delta) => delta.transactionId)).toEqual(['h1', 'h3']);
});

test('the chat cap of the day holds in the SQLite of the object', async () => {
  const statuses: Array<number> = [];
  for (let index = 0; index < 4; index += 1) {
    statuses.push((await post('/public/chat')).status);
  }
  expect(statuses).toEqual([200, 200, 200, 429]);
});

test('an origin that is not allowed gets 403 and no socket', async () => {
  const response = await fetch(`${base}/sync`, {
    headers: { upgrade: 'websocket', origin: 'https://evil.example' },
  });
  expect(response.status).toBe(403);
});

test('the sync socket on the hibernation API: backlog, live deltas, sleep, wake, alarm', async () => {
  const first = connect();
  const second = connect();
  try {
    // The backlog of the pull, and the actor from the header that the Worker set.
    await until(() => first.seen.includes('h3') && second.seen.includes('h3'), 'the backlog');
    expect(first.actors).toEqual(['owner']);
    // A push on one socket reaches the pull stream of the other, live.
    await second.push('p1', 'pushed');
    await until(() => first.seen.includes('p1'), 'the pushed delta on the other socket');
    // A commit over HTTP reaches both.
    await post('/notes?id=h4&title=four');
    await until(() => first.seen.includes('h4') && second.seen.includes('h4'), 'the HTTP delta');
    const before = await debug();
    expect(before).toMatchObject({ open: 2, awake: 2 });
    expect(first.opened()).toBe(1);

    // Idle. The client pings each 5 s, and the runtime answers while the object sleeps.
    await Bun.sleep(14_000);
    const woke = await debug();
    // The object was built again, both sockets are still open, and neither has a session in memory.
    expect(woke.build).toBe(before.build + 1);
    expect(woke).toMatchObject({ open: 2, awake: 0 });
    // No ping timed out, so neither client opened a second socket while the object slept.
    expect(first.opened()).toBe(1);
    expect(first.closes).toEqual([]);

    // A commit after the wake closes each sleeping socket with 1012. Each client connects and pulls again.
    await post('/notes?id=h5&title=five');
    await until(
      () => first.seen.includes('h5') && second.seen.includes('h5'),
      'the delta after the wake',
    );
    expect(first.closes).toEqual([1012]);
    expect(first.opened()).toBe(2);
    // The second pull started at the client's last sync ID, so nothing came twice.
    expect(first.seen.filter((id) => id === 'h4')).toHaveLength(1);

    // The object sleeps again. A push on a sleeping socket closes it, and the client sends it again.
    await Bun.sleep(14_000);
    await second.push('p2', 'pushed after sleep');
    await until(
      () => first.seen.includes('p2') && second.seen.includes('p2'),
      'the push after a sleep',
    );
    expect(first.seen.filter((id) => id === 'p2')).toHaveLength(1);

    // An alarm wakes the sleeping object, commits as a job would, and the delta reaches both.
    await post('/alarm?in=12000');
    await until(
      () =>
        first.seen.some((id) => id.startsWith('alarm-')) &&
        second.seen.some((id) => id.startsWith('alarm-')),
      'the delta of the alarm',
      25_000,
    );
  } finally {
    await first.stop();
    await second.stop();
  }
}, 90_000);
