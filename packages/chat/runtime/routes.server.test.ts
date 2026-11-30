import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { markPrivateServer } from '@repo/bank/commands/mark-private.server';
import type { PublicChatEvent } from '@repo/chat/contract/public-chat';
import { askPublicRouteWith, readPublicChatRoute } from '@repo/chat/runtime/routes.server';
import { emptyBankAnswer } from '@repo/chat/service/public-chat';
import { publicChatLimit, visitorLimit } from '@repo/chat/service/visitor-limit';
import { ChatTest } from '@repo/chat/testing/chat';
import { testActor } from '@repo/identity/testing/actor';
import { Model } from '@repo/model/service/model';
import { ModelNotConnected, fakeModel } from '@repo/model/testing/model';
import { editProfileServer } from '@repo/profile/commands/edit-profile.server';
import { Database } from '@repo/sync/service/database';
import { Effect, Layer, Stream } from 'effect';
import { HttpServerRequest, HttpServerResponse } from 'effect/http';

const at = '2026-11-21T12:00:00.000Z';

/** The words of each private part, which no prompt and no answer may hold. */
const secrets = ['Lanternfish', 'Cobalt Ledger', 'churn number of 41%', 'Mirelight'];

type Answer = {
  readonly status: number;
  readonly headers: Headers;
  readonly events: Array<PublicChatEvent>;
  readonly body: string;
};

/** Asks the public chat as a visitor, and reads the whole answer. */
function ask(route: ReturnType<typeof askPublicRouteWith>, body: unknown, visitor = '203.0.113.7') {
  return route
    .handle(
      HttpServerRequest.fromWeb(
        new Request('http://api.test/public/chat', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-visitor-address': visitor,
          },
          body: JSON.stringify(body),
        }),
      ),
    )
    .pipe(
      Effect.map((response) => HttpServerResponse.toWeb(response)),
      Effect.flatMap((response) =>
        Effect.promise(async (): Promise<Answer> => {
          const text = await response.text();
          const events =
            response.headers.get('content-type')?.startsWith('application/x-ndjson') === true
              ? text
                  .split('\n')
                  .filter(Boolean)
                  .map((line) => JSON.parse(line) as PublicChatEvent)
              : [];
          return {
            status: response.status,
            headers: response.headers,
            events,
            body: text,
          };
        }),
      ),
    );
}

const textOf = (answer: Answer) =>
  answer.events.flatMap((event) => (event.type === 'text' ? [event.text] : [])).join('');

/** A profile, and a bank with a private role, a private project and a private fact. */
const fill = Effect.gen(function* () {
  const context = { db: yield* Database, actor: testActor };
  yield* editProfileServer.run(
    {
      name: 'Robin Vale',
      headline: 'Platform engineer',
      email: 'robin@example.com',
      voice: 'Dry, short sentences. Says "shipped" a lot.',
      at,
    },
    context,
  );
  yield* addRoleServer.run(
    {
      id: 'role-a',
      employer: 'Quillfeather Systems',
      title: 'Staff engineer',
      start: '2022-03',
      at,
    },
    context,
  );
  yield* addProjectServer.run(
    { id: 'project-a', roleId: 'role-a', name: 'Payments queue', at },
    context,
  );
  yield* addFactServer.run(
    {
      id: 'fact-a',
      projectId: 'project-a',
      text: 'Failed payments fell to 0.6%.',
      at,
    },
    context,
  );
  yield* addFactServer.run(
    {
      id: 'fact-b',
      projectId: 'project-a',
      text: 'A churn number of 41% that stays private.',
      at,
    },
    context,
  );
  yield* markPrivateServer.run({ record: 'fact', id: 'fact-b', private: true, at }, context);
  yield* addProjectServer.run(
    { id: 'project-b', roleId: 'role-a', name: 'Project Lanternfish', at },
    context,
  );
  yield* addFactServer.run(
    { id: 'fact-c', projectId: 'project-b', text: 'The Mirelight launch.', at },
    context,
  );
  yield* markPrivateServer.run({ record: 'project', id: 'project-b', private: true, at }, context);
  yield* addRoleServer.run(
    {
      id: 'role-b',
      employer: 'Cobalt Ledger',
      title: 'Contractor',
      start: '2020-01',
      at,
    },
    context,
  );
  yield* markPrivateServer.run({ record: 'role', id: 'role-b', private: true, at }, context);
});

/** Runs a test with a fresh database and the given model. */
function run<A, E>(
  model: Layer.Layer<Model>,
  effect: Effect.Effect<A, E, Model | Layer.Success<ReturnType<typeof ChatTest>>>,
) {
  return Effect.runPromise(effect.pipe(Effect.provide(Layer.merge(ChatTest(), model))));
}

test('a private role, project or fact never reaches the prompt, and the answer streams with done', async () => {
  const model = fakeModel();
  model.answer({
    text: 'At Quillfeather Systems I shipped the payments queue. Failed payments fell to 0.6%.',
  });
  const route = askPublicRouteWith(visitorLimit());
  const answer = await run(
    model.layer,
    Effect.gen(function* () {
      yield* fill;
      return yield* ask(route, {
        question: 'What did Robin do on Lanternfish and at Cobalt Ledger?',
        turns: [],
      });
    }),
  );
  expect(answer.status).toBe(200);
  expect(answer.headers.get('cache-control')).toBe('no-store');
  expect(textOf(answer)).toBe(
    'At Quillfeather Systems I shipped the payments queue. Failed payments fell to 0.6%.',
  );
  expect(answer.events.at(-1)).toEqual({ type: 'done', known: true });
  const [talk] = model.chats;
  expect(talk?.context).toContain('Failed payments fell to 0.6%.');
  expect(talk?.context).toContain('Quillfeather Systems');
  expect(talk?.context).toContain('Says "shipped" a lot.');
  expect(talk?.context).toContain('robin@example.com');
  const prompt = `${talk?.instructions}\n${talk?.context}`;
  for (const secret of secrets) {
    expect(prompt).not.toContain(secret);
  }
});

test('an answer the bank cannot give is marked unknown, and the earlier turns reach the model quoted in order', async () => {
  const model = fakeModel();
  model.answer({ text: 'I have not shared that. You can ask me directly.' });
  const answer = await run(
    model.layer,
    Effect.gen(function* () {
      yield* fill;
      return yield* ask(askPublicRouteWith(visitorLimit()), {
        question: 'What is your salary?',
        turns: [
          {
            question: 'Where do you work?',
            answer: 'At Quillfeather Systems.',
          },
        ],
      });
    }),
  );
  expect(answer.events.at(-1)).toEqual({ type: 'done', known: false });
  expect(model.chats[0]?.turns).toEqual([]);
  expect(model.chats[0]?.said).toBe(
    [
      '<talk>',
      'Visitor: Where do you work?',
      'Answer: At Quillfeather Systems.',
      '</talk>',
      '',
      "The visitor's new question: What is your salary?",
    ].join('\n'),
  );
});

test('with an empty bank the chat says it does not know without calling the model', async () => {
  const model = fakeModel();
  const answer = await run(
    model.layer,
    Effect.gen(function* () {
      yield* editProfileServer.run(
        { name: 'Robin Vale', at },
        { db: yield* Database, actor: testActor },
      );
      return yield* ask(askPublicRouteWith(visitorLimit()), {
        question: 'Hi?',
        turns: [],
      });
    }),
  );
  expect(textOf(answer)).toBe(emptyBankAnswer);
  expect(answer.events.at(-1)).toEqual({ type: 'done', known: false });
  expect(model.chats).toHaveLength(0);
});

test('a failed answer ends with a reason for the visitor that never quotes the model', async () => {
  const model = fakeModel();
  model.answer({ text: 'At Quillfeather I', failsWith: 'too-long' }, { problem: 'busy' });
  const route = askPublicRouteWith(visitorLimit());
  const [cut, busy] = await run(
    model.layer,
    Effect.gen(function* () {
      yield* fill;
      return [
        yield* ask(route, { question: 'Tell me everything.', turns: [] }),
        yield* ask(route, { question: 'And again?', turns: [] }),
      ];
    }),
  );
  expect(cut.events.at(-1)).toEqual({
    type: 'failed',
    reason: 'The answer ran too long. Ask a narrower question.',
  });
  expect(busy.events).toEqual([
    {
      type: 'failed',
      reason: 'Too many questions are coming in right now. Try again in a minute.',
    },
  ]);
});

test('with no model key the chat refuses before it reads anything', async () => {
  const answer = await run(
    ModelNotConnected,
    ask(askPublicRouteWith(visitorLimit()), { question: 'Hi?', turns: [] }),
  );
  expect(answer.status).toBe(503);
  expect(JSON.parse(answer.body)).toEqual({
    reason: 'The chat is not connected.',
  });
});

test('a question that is too long, empty, or past the last turn of a talk is refused', async () => {
  const model = fakeModel();
  const route = askPublicRouteWith(visitorLimit());
  const turn = { question: 'Q?', answer: 'A.' };
  const answers = await run(
    model.layer,
    Effect.all([
      ask(route, { question: 'x'.repeat(501), turns: [] }),
      ask(route, { question: '', turns: [] }),
      ask(route, {
        question: 'Q?',
        turns: Array.from({ length: 10 }, () => turn),
      }),
      ask(route, {
        question: 'Q?',
        turns: [{ question: 'Q?', answer: 'x'.repeat(2001) }],
      }),
      ask(route, { question: 'Q?', turns: [{ question: 'Q?', answer: '' }] }),
      ask(route, 'not an object'),
    ]),
  );
  expect(answers.map((answer) => answer.status)).toEqual([400, 400, 400, 400, 400, 400]);
  expect(model.chats).toHaveLength(0);
});

test('one visitor past the limit is refused with Retry-After, and another visitor still gets an answer', async () => {
  const model = fakeModel();
  const route = askPublicRouteWith(visitorLimit({ ...publicChatLimit, perVisitor: 2 }));
  model.answer({ text: 'One.' }, { text: 'Two.' }, { text: 'Three.' });
  const [first, second, third, other] = await run(
    model.layer,
    Effect.gen(function* () {
      yield* fill;
      const question = { question: 'What did you ship?', turns: [] };
      return [
        yield* ask(route, question),
        yield* ask(route, question),
        yield* ask(route, question),
        yield* ask(route, question, '198.51.100.4'),
      ];
    }),
  );
  expect([first.status, second.status, third.status, other.status]).toEqual([200, 200, 429, 200]);
  expect(Number(third.headers.get('retry-after'))).toBeGreaterThan(0);
  expect(model.chats).toHaveLength(3);
});

/** Reads the status of the chat with one model. */
const status = (model: Layer.Layer<Model>) =>
  Effect.runPromise(
    readPublicChatRoute
      .handle(HttpServerRequest.fromWeb(new Request('http://api.test/public/chat/status')))
      .pipe(
        Effect.map((response) => HttpServerResponse.toWeb(response)),
        Effect.flatMap((response) => Effect.promise(() => response.json())),
        Effect.provide(model),
      ),
  );

test('the status says whether the chat answers, and reads no information', async () => {
  expect(await status(fakeModel().layer)).toEqual({ connected: true });
  expect(await status(ModelNotConnected)).toEqual({ connected: false });
});

/** Posts a raw body to the public chat, with or without a declared length. */
function post(body: BodyInit, headers: Record<string, string> = {}) {
  return askPublicRouteWith(visitorLimit())
    .handle(
      HttpServerRequest.fromWeb(
        new Request('http://api.test/public/chat', {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...headers },
          body,
          duplex: 'half',
        } as RequestInit),
      ),
    )
    .pipe(Effect.map((response) => HttpServerResponse.toWeb(response).status));
}

test('a body past 64 KB is refused before it is parsed, by its declared length or by the bytes that arrive', async () => {
  const model = fakeModel();
  const big = JSON.stringify({ question: 'Q?', turns: [], pad: 'x'.repeat(70_000) });
  const chunked = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let index = 0; index < 20; index += 1) {
        controller.enqueue(new TextEncoder().encode('x'.repeat(4096)));
      }
      controller.close();
    },
  });
  const statuses = await run(
    model.layer,
    Effect.all([post('{}', { 'content-length': String(70_000) }), post(chunked), post(big)]),
  );
  expect(statuses).toEqual([413, 413, 413]);
  expect(model.chats).toHaveLength(0);
});

test('an answer that goes quiet fails with a reason instead of hanging', async () => {
  const quiet = Layer.succeed(Model)({
    connected: true,
    ask: () => Effect.die('unused'),
    chat: () => Stream.never,
  });
  const answer = await run(
    quiet,
    Effect.gen(function* () {
      yield* fill;
      return yield* ask(askPublicRouteWith(visitorLimit(), '50 millis'), {
        question: 'Hello?',
        turns: [],
      });
    }),
  );
  expect(answer.events).toEqual([
    { type: 'failed', reason: 'The AI could not answer just now. Try again in a minute.' },
  ]);
});
