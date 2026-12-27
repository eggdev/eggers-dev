import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import nodePath from 'node:path';

/**
 * The API Worker on the real Workers runtime, for the tests in `apps/api/workerd`:
 * `wrangler dev` with the stand-in web Worker of `caller/` in front, the
 * development identity, and a fresh SQLite folder. Wrangler and each workerd
 * process that it starts run in a process group of their own, and `stop`
 * ends the whole group, so no runtime outlives the tests.
 */

const apiFolder = nodePath.join(import.meta.dirname, '../..');
const wranglerBin = nodePath.join(apiFolder, '../../node_modules/.bin/wrangler');

/** A port that no process listens on now. */
function freePort(): number {
  const probe = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: () => new Response() });
  const { port } = probe;
  void probe.stop(true);
  if (port === undefined) {
    throw new Error('No free port.');
  }
  return port;
}

/** Whether any process of the group still runs. */
function groupAlive(pid: number): boolean {
  try {
    process.kill(-pid, 0);
    return true;
  } catch {
    // A process group that cannot be probed is no longer available to this test.
    return false;
  }
}

/** Resolves after `ms`, with a timer, for a deadline. */
export const after = (ms: number) =>
  new Promise<'late'>((resolve) => {
    setTimeout(() => resolve('late'), ms);
  });

export type Runtime = {
  /** The origin of the caller, such as `http://127.0.0.1:8123`. */
  readonly origin: string;
  /** The output of Wrangler so far, for the message of a failed test. */
  readonly log: () => string;
  /** Stops Wrangler and each process of its group, and deletes the SQLite folder. */
  readonly stop: () => Promise<void>;
};

/**
 * The config of the API Worker, as `apps/api/wrangler.jsonc` has it, with
 * `vars` over its variables. `wrangler dev` gives `--var` only to the first
 * config, the caller, so the settings of the API go in its own config. The
 * test has no secrets, so the config names none. It has no `AI` binding
 * either: that binding always calls Cloudflare, which needs a login and costs
 * neurons. So the model is off unless `vars` names a provider.
 */
function apiConfig(vars: globalThis.Record<string, string>): string {
  const config = Bun.JSONC.parse(readFileSync(nodePath.join(apiFolder, 'wrangler.jsonc'), 'utf-8'));
  if (typeof config !== 'object' || config === null || !('vars' in config)) {
    throw new Error('apps/api/wrangler.jsonc has no vars.');
  }
  const own: unknown = config.vars;
  return JSON.stringify({
    ...config,
    // The settings are variables here, and a name may not be both.
    secrets: undefined,
    ai: undefined,
    containers: undefined,
    main: nodePath.join(apiFolder, 'src/worker.ts'),
    vars: {
      ...(typeof own === 'object' ? own : {}),
      MODEL_PROVIDER: 'off',
      DECISION_PROVIDER: 'off',
      ...vars,
    },
  });
}

/**
 * Starts `wrangler dev`, and resolves when it is ready. `vars` are the
 * settings of the API Worker. Wrangler reads no `.env` file and no variable
 * of this process, so the run is the same on every machine.
 */
export async function startRuntime(vars: globalThis.Record<string, string>): Promise<Runtime> {
  const port = freePort();
  const state = mkdtempSync(nodePath.join(tmpdir(), 'eggers-dev-workerd-'));
  const config = nodePath.join(state, 'api.wrangler.json');
  writeFileSync(config, apiConfig(vars));
  const child = Bun.spawn(
    [
      wranglerBin,
      'dev',
      '-c',
      'workerd/caller/wrangler.jsonc',
      '-c',
      config,
      '--port',
      String(port),
      '--ip',
      '127.0.0.1',
      '--inspector-port',
      String(freePort()),
      '--persist-to',
      nodePath.join(state, 'storage'),
      '--show-interactive-dev-session=false',
    ],
    {
      cwd: apiFolder,
      env: {
        PATH: process.env['PATH'] ?? '',
        HOME: process.env['HOME'] ?? '',
        WRANGLER_SEND_METRICS: 'false',
        CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: 'false',
        CI: '1',
      },
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
      detached: true,
    },
  );
  let output = '';
  const ready = Promise.withResolvers<true>();
  const read = async (stream: ReadableStream<Uint8Array>) => {
    const decoder = new TextDecoder();
    for await (const chunk of stream) {
      output += decoder.decode(chunk, { stream: true });
      if (output.includes(`Ready on http://127.0.0.1:${port}`)) {
        ready.resolve(true);
      }
    }
  };
  void read(child.stdout);
  void read(child.stderr);
  const exited = async () => {
    const code = await child.exited;
    ready.reject(new Error(`wrangler dev stopped with exit code ${code}:\n${output}`));
  };
  void exited();

  // A test run that ends early, such as after a failed `beforeAll`, still
  // stops the group.
  const kill = () => {
    if (groupAlive(child.pid)) {
      process.kill(-child.pid, 'SIGKILL');
    }
  };
  process.on('exit', kill);

  const stop = async () => {
    process.off('exit', kill);
    if (groupAlive(child.pid)) {
      process.kill(-child.pid, 'SIGTERM');
      if ((await Promise.race([child.exited, after(10_000)])) === 'late' || groupAlive(child.pid)) {
        process.kill(-child.pid, 'SIGKILL');
        await child.exited;
      }
    }
    rmSync(state, { recursive: true, force: true });
  };

  if ((await Promise.race([ready.promise, after(60_000)])) === 'late') {
    await stop();
    throw new Error(`wrangler dev was not ready within 60 seconds:\n${output}`);
  }
  return { origin: `http://127.0.0.1:${port}`, log: () => output, stop };
}

/** The text of each answer of the fake Claude API, in pieces, with a pause between them. */
const pieces = ['I built ', 'the payment ', 'ledger.'];

/** One event of the streamed Messages API, as Server-Sent Events. */
const event = (data: globalThis.Record<string, unknown>) =>
  `event: ${String(data['type'])}\ndata: ${JSON.stringify(data)}\n\n`;

/**
 * The answer of the fake Claude API to a call that does not stream, such as
 * the technology search of a project: JSON that names no technology, so the
 * catalog matcher's names stand alone.
 */
const plainAnswer = {
  id: 'msg_test',
  type: 'message',
  role: 'assistant',
  model: 'claude-test',
  content: [{ type: 'text', text: JSON.stringify({ technologies: [] }) }],
  stop_reason: 'end_turn',
  stop_sequence: null,
  usage: { input_tokens: 10, output_tokens: 6 },
};

/**
 * A stand-in for the Claude API on this machine: each `POST /v1/messages`
 * that streams gets `pieces` as the Messages API streams an answer, 100 ms
 * apart, so a test sees the answer leave the Worker piece by piece. A call
 * that does not stream gets `plainAnswer`.
 */
export function fakeClaude() {
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    async fetch(request) {
      if (new URL(request.url).pathname !== '/v1/messages' || request.method !== 'POST') {
        return new Response('not found', { status: 404 });
      }
      const call: unknown = await request.json();
      if (typeof call !== 'object' || call === null || Reflect.get(call, 'stream') !== true) {
        return Response.json(plainAnswer);
      }
      const encoder = new TextEncoder();
      const body = new ReadableStream<Uint8Array>({
        async start(controller) {
          const send = (data: globalThis.Record<string, unknown>) =>
            controller.enqueue(encoder.encode(event(data)));
          send({
            type: 'message_start',
            message: {
              id: 'msg_test',
              type: 'message',
              role: 'assistant',
              model: 'claude-test',
              content: [],
              stop_reason: null,
              stop_sequence: null,
              usage: { input_tokens: 10, output_tokens: 1 },
            },
          });
          send({
            type: 'content_block_start',
            index: 0,
            content_block: { type: 'text', text: '' },
          });
          for (const text of pieces) {
            send({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } });
            await after(100);
          }
          send({ type: 'content_block_stop', index: 0 });
          send({
            type: 'message_delta',
            delta: { stop_reason: 'end_turn', stop_sequence: null },
            usage: { output_tokens: 6 },
          });
          send({ type: 'message_stop' });
          controller.close();
        },
      });
      return new Response(body, { headers: { 'content-type': 'text/event-stream' } });
    },
  });
  return { url: server.url.origin, pieces, stop: () => server.stop(true) };
}

function firstChoiceCriterion(criteria: unknown): string {
  if (globalThis.Array.isArray(criteria)) {
    return String(criteria[0] ?? '');
  }
  if (typeof criteria === 'object' && criteria !== null) {
    return Object.keys(criteria)[0] ?? '';
  }
  return '';
}

function layaAnswerFor(question: unknown): globalThis.Record<string, unknown> {
  if (typeof question !== 'object' || question === null) {
    return { type: 'noul', noul: 0.9, confidence: 0.9, answer_confidence: 0.9 };
  }
  const type = Reflect.get(question, 'type');
  const criteria = Reflect.get(question, 'criteria');
  if (type === 'choice') {
    const first = firstChoiceCriterion(criteria);
    return {
      type: 'choice',
      choice: first,
      probabilities: { [first]: 0.9 },
      confidence: 0.9,
      answer_confidence: 0.9,
    };
  }
  if (type === 'score') {
    const length = globalThis.Array.isArray(criteria) ? criteria.length : 5;
    const top = Math.max(0, length - 1);
    return {
      type: 'score',
      score: top * 0.85,
      probabilities: { [String(top)]: 0.85 },
      confidence: 0.85,
      answer_confidence: 0.85,
    };
  }
  return { type: 'noul', noul: 0.9, confidence: 0.9, answer_confidence: 0.9 };
}

/**
 * Stand-in Laya HTTP server on `127.0.0.1` for workerd integration tests: answers
 * `/v1/systemone` and `/v1/systemone/batch` without spawning a container.
 */
export function fakeLaya() {
  const requests: { path: string; body: unknown }[] = [];
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    async fetch(request) {
      const { pathname } = new URL(request.url);
      if (
        request.method !== 'POST' ||
        (pathname !== '/v1/systemone' && pathname !== '/v1/systemone/batch')
      ) {
        return new Response('not found', { status: 404 });
      }
      const body: unknown = await request.json();
      requests.push({ path: pathname, body });
      const rawQuestions: unknown =
        typeof body === 'object' && body !== null ? Reflect.get(body, 'questions') : undefined;
      const answers =
        typeof rawQuestions === 'object' && rawQuestions !== null
          ? Object.fromEntries(
              Object.entries(rawQuestions).map(([key, q]) => [key, layaAnswerFor(q)]),
            )
          : {};
      if (pathname === '/v1/systemone/batch') {
        const states: unknown =
          typeof body === 'object' && body !== null ? Reflect.get(body, 'states') : undefined;
        const count = globalThis.Array.isArray(states) ? states.length : 0;
        return Response.json({
          results: globalThis.Array.from({ length: count }, () => ({
            model: 'multilingual',
            answers,
            usage: { input_tokens: 40, output_tokens: 0 },
          })),
        });
      }
      return Response.json({
        model: 'multilingual',
        answers,
        usage: { input_tokens: 40, output_tokens: 0 },
      });
    },
  });
  return { url: server.url.origin, requests, stop: () => server.stop(true) };
}
