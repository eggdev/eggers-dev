import { afterAll, beforeAll, expect, test } from 'bun:test';

import type { Change } from '@repo/sync/types/protocol';
import * as Protocol from '@repo/sync/types/protocol';
import * as Writing from '@repo/writing/contract/writing';
import { Effect, Fiber, Layer, Schedule, Stream } from 'effect';
import { RpcClient, RpcSerialization } from 'effect/rpc';
import { Socket } from 'effect/socket';

import * as Workerd from '@/test/workerd';
import type { Runtime } from '@/test/workerd';

/**
 * The API Worker and its Durable Object on the real Workers runtime, through
 * `wrangler dev`, with the development identity. The tests share one runtime
 * and run in order: each one builds on the records of the one before.
 */

let runtime: Runtime;
const claude = Workerd.fakeClaude();
const laya = Workerd.fakeLaya();
/** How long the first request after the start took: the object is built and migrates. */
let coldStartMs = 0;

/** The state of the object, from its development route. */
const space = () =>
  fetch(`${runtime.origin}/dev/space`).then(
    (response) => response.json() as Promise<{ build: number; open: number; alarm: number | null }>,
  );

const internal = (path: string) => fetch(`${runtime.origin}/internal${path}`);

const at = '2026-11-30T12:00:00.000Z';

/**
 * One client of the sync socket, as the engine runs it: a pull that ends
 * pulls again from the last sync ID and the loaded groups that the client
 * holds. It records each change that it saw, each socket that it opened, and
 * the code that closed each one. `seen` waits for a change.
 */
function connect() {
  const changes: Change[] = [];
  const closes: number[] = [];
  const waiting = new Set<() => void>();
  let opened = 0;
  let last = 0;
  // The groups that the server loaded, which the next pull names, as the engine does.
  let groups: ReadonlyArray<string> = [];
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
      const rpc = yield* RpcClient.make(Protocol.SyncRpcs);
      ready.resolve(async (transaction) => {
        const [outcome] = await Effect.runPromise(
          rpc
            .Push({ transactions: [transaction] })
            .pipe(Effect.retry(Schedule.spaced('200 millis'))),
        );
        return outcome;
      });
      yield* Effect.suspend(() =>
        rpc.Pull({ lastSyncId: last, groups }).pipe(
          Stream.runForEach((message) =>
            Effect.sync(() => {
              if (message._tag === 'Groups') {
                groups = message.loaded;
              }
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
    push: async (id: string, command: string, input: globalThis.Record<string, unknown>) =>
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
      const outcome = await Promise.race([done.promise, Workerd.after(limit)]);
      waiting.delete(check);
      if (outcome === 'late') {
        throw new Error(`Timed out waiting for ${what}.\n${runtime.log().slice(-3000)}`);
      }
    },
    stop: () => Effect.runPromise(Fiber.interrupt(fiber)),
  };
}

type Client = ReturnType<typeof connect>;

const hasProject = (client: Client, id: string, name?: string) => () =>
  client.changes.some(
    (change) =>
      change.model === 'Project' &&
      change.id === id &&
      (name === undefined || (change.data as { name?: string } | null)?.name === name),
  );

/**
 * Whether the client saw a technology that the search job of a project
 * found. Each project names one technology, so each job writes one record.
 */
const hasTechnology = (client: Client, projectId: string) => () =>
  client.changes.some(
    (change) =>
      change.model === 'ProjectTechnology' &&
      (change.data as { projectId?: string } | null)?.projectId === projectId,
  );

let first: Client;
let second: Client;

beforeAll(async () => {
  runtime = await Workerd.startRuntime({
    NODE_ENV: 'development',
    API_IDENTITY: 'dev',
    MODEL_PROVIDER: 'anthropic',
    ANTHROPIC_API_KEY: 'test-key',
    ANTHROPIC_BASE_URL: claude.url,
    DECISION_PROVIDER: 'laya',
    LAYA_BASE_URL: laya.url,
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
    await Promise.all([claude.stop(), laya.stop()]);
  }
});

test('a push commits in the object, and another client pulls its delta', async () => {
  const outcome = await first.push('t-p1', 'bank/add-project', {
    id: 'p1',
    roleId: '',
    name: 'TypeScript',
    at,
  });
  expect(outcome?.status).toBe('accepted');
  await second.until(hasProject(second, 'p1', 'TypeScript'), 'the project on the other client');
}, 20_000);

test('the alarm runs the job that the commit asked for, and its delta reaches each client', async () => {
  // The project asks for a search of its technologies, 10 seconds after the commit.
  await first.until(hasTechnology(first, 'p1'), 'the technology of the alarm job', 30_000);
  await second.until(hasTechnology(second, 'p1'), 'the technology on the other client');
  // After the job, the alarm waits for the next slot of a schedule.
  const { alarm } = await space();
  expect(alarm).toBeGreaterThan(Date.now());
}, 45_000);

test('the object sleeps with its sockets open, and a job that its alarm runs wakes it', async () => {
  const before = await space();
  expect(before.open).toBe(2);
  // The object may have slept while the job of the last test waited, so the
  // counts start from here.
  const opened = { first: first.opened(), second: second.opened() };
  const closes = { first: first.closes.length, second: second.closes.length };
  // The alarm waits 12 seconds, so the object sleeps first: the runtime puts
  // it to sleep after about 10 idle seconds. The project asks for a search of
  // its technologies, which the alarm runs.
  const held = await fetch(`${runtime.origin}/dev/alarm?in=12000`, { method: 'POST' });
  expect(held.ok).toBe(true);
  await first.push('t-p2', 'bank/add-project', { id: 'p2', roleId: '', name: 'Python', at });
  await second.until(hasProject(second, 'p2'), 'the second project');
  expect(hasTechnology(second, 'p2')()).toBe(false);

  // The job's commit closes each socket that slept with code 1012. Each
  // client connects again and pulls the technology from its last sync ID.
  await first.until(
    hasTechnology(first, 'p2'),
    'the technology of the job that the alarm ran',
    30_000,
  );
  await second.until(hasTechnology(second, 'p2'), 'the technology on the other client', 30_000);
  const woke = await space();
  expect(woke.build).toBeGreaterThan(before.build);
  expect(first.closes.slice(closes.first)).toEqual([1012]);
  expect(second.closes.slice(closes.second)).toEqual([1012]);
  expect(first.opened()).toBe(opened.first + 1);
  expect(second.opened()).toBe(opened.second + 1);
  // The second pull started at the client's last sync ID, so no project came twice.
  expect(second.changes.filter((change) => change.id === 'p2')).toHaveLength(1);
}, 60_000);

test('the public reads pass through the Internal entrypoint, and nothing else does', async () => {
  await first.push('t-profile', 'profile/edit', { name: 'Robin Vale', at });
  const profile = await fetch(`${runtime.origin}/internal/public/profile`);
  expect(profile.status).toBe(200);
  expect(await profile.json()).toMatchObject({ profile: { name: 'Robin Vale' } });
  const status = await fetch(`${runtime.origin}/internal/public/chat/status`);
  expect(await status.json()).toEqual({ connected: true });
  for (const path of ['/internal/health', '/internal/sync', '/internal/studio/chat']) {
    const refused = await fetch(`${runtime.origin}${path}`, { method: 'POST' });
    expect({ path, status: refused.status }).toEqual({ path, status: 404 });
  }
}, 20_000);

test('Writing reads cross the public binding only after the Durable Object commits publication', async () => {
  const post = {
    id: 'post-worker',
    expectedVersion: 0,
    slug: 'from-the-worker',
    title: 'From the Worker',
    summary: 'A fixture post.',
    body: 'The article body.',
    searchTitle: '',
    searchDescription: '',
    previewImage: '',
    showInSearch: true,
  };
  const saved = await first.push('writing-create', Writing.savePost.name, post);
  expect(saved?.status).toBe('accepted');
  const draft = await internal('/public/writing/from-the-worker');
  const ownerRoute = await internal('/studio/query/writing/post-worker');
  expect(draft.status).toBe(404);
  expect(ownerRoute.status).toBe(404);
  const published = await first.push('writing-publish', Writing.publishPost.name, {
    id: post.id,
    expectedVersion: 1,
  });
  expect(published?.status).toBe('accepted');
  const detail = await internal('/public/writing/from-the-worker');
  expect(detail.headers.get('cache-control')).toBe('no-store');
  expect(await detail.json()).toMatchObject({ post: { title: post.title, body: post.body } });
});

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
  const reads: string[] = [];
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
