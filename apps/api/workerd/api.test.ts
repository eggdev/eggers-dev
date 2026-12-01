import { afterAll, beforeAll, expect, test } from 'bun:test';

import type { Change } from '@repo/sync/types/protocol';
import { SyncRpcs } from '@repo/sync/types/protocol';
import { Effect, Fiber, Layer, Schedule, Stream } from 'effect';
import { RpcClient, RpcSerialization } from 'effect/rpc';
import { Socket } from 'effect/socket';

import { fakeClaude, startRuntime } from '@/test/workerd';
import type { Runtime } from '@/test/workerd';

/**
 * The API Worker and its Durable Object on the real Workers runtime, through
 * `wrangler dev`, with the development identity. The tests share one runtime
 * and run in order: each one builds on the records of the one before.
 */

let runtime: Runtime;
const claude = fakeClaude();
/** How long the first request after the start took: the object is built and migrates. */
let coldStartMs = 0;

/** Resolves after `ms`, with a timer, for a deadline. */
const after = (ms: number) =>
  new Promise<'late'>((resolve) => {
    setTimeout(() => resolve('late'), ms);
  });

/** The state of the object, from its development route. */
const space = () =>
  fetch(`${runtime.origin}/dev/space`).then(
    (response) => response.json() as Promise<{ build: number; open: number; alarm: number | null }>,
  );

const at = '2026-11-30T12:00:00.000Z';

/**
 * One client of the sync socket, as the engine runs it: a pull that ends
 * pulls again from the last sync ID that the client holds. It records each
 * change that it saw, each socket that it opened, and the code that closed
 * each one. `seen` waits for a change.
 */
function connect() {
  const changes: Array<Change> = [];
  const closes: Array<number> = [];
  const waiting = new Set<() => void>();
  let opened = 0;
  let last = 0;
  const notify = () => {
    for (const check of waiting) {
      check();
    }
  };
  const watched = Layer.succeed(Socket.WebSocketConstructor)((url) => {
    const socket = new WebSocket(url, { headers: { 'x-dev-user-id': 'owner-test' } });
    opened += 1;
    socket.addEventListener('close', (closed) => {
      closes.push(closed.code);
      notify();
    });
    return socket;
  });
  const protocol = RpcClient.layerProtocolSocket({ retryTransientErrors: true }).pipe(
    Layer.provide(Socket.layerWebSocket(`${runtime.origin.replace('http', 'ws')}/sync`)),
    Layer.provide(watched),
    Layer.provide(RpcSerialization.layerJson),
  );
  type Push = (transaction: {
    id: string;
    command: string;
    input: unknown;
  }) => Promise<{ readonly status: string } | undefined>;
  const ready = Promise.withResolvers<Push>();
  const fiber = Effect.runFork(
    Effect.gen(function* () {
      const rpc = yield* RpcClient.make(SyncRpcs);
      ready.resolve(async (transaction) => {
        const [outcome] = await Effect.runPromise(
          rpc
            .Push({ transactions: [transaction] })
            .pipe(Effect.retry(Schedule.spaced('200 millis'))),
        );
        return outcome;
      });
      yield* Effect.suspend(() =>
        rpc.Pull({ lastSyncId: last, groups: ['space:general'] }).pipe(
          Stream.runForEach((message) =>
            Effect.sync(() => {
              // A group that loads sends its snapshot as a backfill, and later events as deltas.
              for (const delta of message._tag === 'Deltas' ? message.deltas : message.backfill) {
                last = Math.max(last, delta.syncId);
                changes.push(...delta.changes);
              }
              notify();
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
    changes,
    closes,
    opened: () => opened,
    /** Sends one transaction, again after a socket that the object closed. */
    push: async (id: string, command: string, input: Record<string, unknown>) =>
      (await ready.promise)({ id, command, input }),
    /** Resolves when `holds` is true of what the client saw, or fails after `limit`. */
    until: async (holds: () => boolean, what: string, limit = 10_000) => {
      const done = Promise.withResolvers<true>();
      const check = () => {
        if (holds()) {
          done.resolve(true);
        }
      };
      waiting.add(check);
      check();
      const outcome = await Promise.race([done.promise, after(limit)]);
      waiting.delete(check);
      if (outcome === 'late') {
        throw new Error(`Timed out waiting for ${what}.\n${runtime.log().slice(-3000)}`);
      }
    },
    stop: () => Effect.runPromise(Fiber.interrupt(fiber)),
  };
}

type Client = ReturnType<typeof connect>;

const hasNote = (client: Client, id: string, title?: string) => () =>
  client.changes.some(
    (change) =>
      change.model === 'Note' &&
      change.id === id &&
      (title === undefined || (change.data as { title?: string } | null)?.title === title),
  );

const countOf = (client: Client) => () =>
  client.changes.findLast((change) => change.model === 'SpaceNoteCount')?.data as
    | { noteCount?: number }
    | undefined;

const hasCount = (client: Client, noteCount: number) => () =>
  countOf(client)()?.noteCount === noteCount;

let first: Client;
let second: Client;

beforeAll(async () => {
  runtime = await startRuntime({
    NODE_ENV: 'development',
    API_IDENTITY: 'dev',
    MODEL_PROVIDER: 'anthropic',
    ANTHROPIC_API_KEY: 'test-key',
    ANTHROPIC_BASE_URL: claude.url,
  });
  const started = performance.now();
  const health = await fetch(`${runtime.origin}/health`);
  coldStartMs = performance.now() - started;
  if (!health.ok) {
    throw new Error(`/health answered ${health.status}.\n${runtime.log().slice(-6000)}`);
  }
  console.log(`The first request after a cold start took ${Math.round(coldStartMs)} ms.`);
  first = connect();
  second = connect();
}, 90_000);

afterAll(async () => {
  try {
    await Promise.all([first?.stop(), second?.stop()]);
  } finally {
    await runtime?.stop();
    await claude.stop();
  }
});

test('a push commits in the object, and another client pulls its delta', async () => {
  const outcome = await first.push('t-n1', 'notes/create', {
    id: 'n1',
    spaceId: 'general',
    title: 'one',
    at,
  });
  expect(outcome?.status).toBe('accepted');
  await second.until(hasNote(second, 'n1', 'one'), 'the note on the other client');
}, 20_000);

test('the alarm runs the job that the commit asked for, and its delta reaches each client', async () => {
  await first.until(hasCount(first, 1), 'the count of the alarm job');
  await second.until(hasCount(second, 1), 'the count on the other client');
  // After the job, the alarm waits for the next slot of a schedule.
  const { alarm } = await space();
  expect(alarm).toBeGreaterThan(Date.now());
}, 20_000);

test('the object sleeps with its sockets open, and a job that its alarm runs wakes it', async () => {
  const before = await space();
  expect(before.open).toBe(2);
  expect(first.opened()).toBe(1);
  expect(second.opened()).toBe(1);
  // The alarm waits 12 seconds, so the object sleeps first: the runtime puts
  // it to sleep after about 10 idle seconds. The note asks for a count job,
  // which the alarm runs.
  const held = await fetch(`${runtime.origin}/dev/alarm?in=12000`, { method: 'POST' });
  expect(held.ok).toBe(true);
  await first.push('t-n2', 'notes/create', { id: 'n2', spaceId: 'general', title: 'two', at });
  await second.until(hasNote(second, 'n2'), 'the second note');
  expect(countOf(second)()?.noteCount).toBe(1);

  // The job's commit closes each socket that slept with code 1012. Each
  // client connects again and pulls the count from its last sync ID.
  await first.until(hasCount(first, 2), 'the count of the job that the alarm ran', 30_000);
  await second.until(hasCount(second, 2), 'the count on the other client', 30_000);
  const woke = await space();
  expect(woke.build).toBeGreaterThan(before.build);
  expect(first.closes).toEqual([1012]);
  expect(second.closes).toEqual([1012]);
  expect(first.opened()).toBe(2);
  // The second pull started at the client's last sync ID, so no note came twice.
  expect(second.changes.filter((change) => change.id === 'n2')).toHaveLength(1);
}, 60_000);

test('the public reads pass through the Internal entrypoint, and nothing else does', async () => {
  await first.push('t-profile', 'profile/edit', { name: 'Robin Vale', at });
  const profile = await fetch(`${runtime.origin}/internal/public/profile`);
  expect(profile.status).toBe(200);
  expect(await profile.json()).toMatchObject({ profile: { name: 'Robin Vale' } });
  const status = await fetch(`${runtime.origin}/internal/public/chat/status`);
  expect(await status.json()).toEqual({ connected: true });
  for (const path of [
    '/internal/health',
    '/internal/sync',
    '/internal/studio/chat',
    '/internal/mcp',
  ]) {
    const refused = await fetch(`${runtime.origin}${path}`, { method: 'POST' });
    expect({ path, status: refused.status }).toEqual({ path, status: 404 });
  }
}, 20_000);

test('the public chat streams its answer through the binding, piece by piece', async () => {
  await first.push('t-role', 'bank/add-role', {
    id: 'r1',
    employer: 'Ledgerline',
    title: 'Engineer',
    at,
  });
  const answer = await fetch(`${runtime.origin}/internal/public/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-visitor': '203.0.113.7' },
    body: JSON.stringify({ question: 'What did you build?', turns: [] }),
  });
  expect(answer.status).toBe(200);
  expect(answer.headers.get('content-type')).toContain('application/x-ndjson');
  const decoder = new TextDecoder();
  const reads: Array<string> = [];
  for await (const chunk of answer.body ?? []) {
    reads.push(decoder.decode(chunk, { stream: true }));
  }
  const events = reads
    .join('')
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => JSON.parse(line) as { type: string; text?: string });
  expect(events.filter((event) => event.type === 'text').map((event) => event.text)).toEqual(
    claude.pieces,
  );
  expect(events.at(-1)?.type).toBe('done');
  // The pieces left the Worker as the model wrote them, not as one body.
  expect(reads.length).toBeGreaterThan(1);
}, 30_000);
