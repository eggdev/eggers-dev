import { expect, test } from 'bun:test';

import * as RoutesServer from '@repo/chat/runtime/routes.server';
import * as PublicChat from '@repo/chat/service/public-chat';
import * as VisitorLimit from '@repo/chat/service/visitor-limit';
import * as PublicChat2 from '@repo/chat/testing/public-chat';
import * as Actor from '@repo/identity/testing/actor';
import type { Model } from '@repo/model/service/model';
import * as Model2 from '@repo/model/testing/model';
import { editProfileServer } from '@repo/profile/commands/edit-profile.server';
import * as Database2 from '@repo/sync/service/database';
import { Effect } from 'effect';
import type { Layer } from 'effect';
import { HttpServerRequest, HttpServerResponse } from 'effect/http';

/** Runs a test with a fresh database and the given model. */
const run = <A, E>(...args: Parameters<typeof PublicChat2.withChat<A, E>>) =>
  Effect.runPromise(PublicChat2.withChat(...args));

const at = '2026-11-21T12:00:00.000Z';

/** The words of each private part, which no prompt and no answer may hold. */
const secrets = [
  'Lanternfish',
  'Cobalt Ledger',
  'churn number of 41%',
  'Mirelight',
  'Ledger sync',
  'Elixir',
  'Haskell',
];

test('a private role, project or fact never reaches the prompt, and the answer streams with done', async () => {
  const model = Model2.fakeModel();
  model.answer({
    text: 'At Quillfeather Systems I shipped the payments queue. Failed payments fell to 0.6%.',
  });
  const route = RoutesServer.askPublicRouteWith({ windows: VisitorLimit.visitorLimit() });
  const answer = await run(
    model.layer,
    Effect.gen(function* () {
      yield* PublicChat2.fill;
      return yield* PublicChat2.ask(route, {
        question: 'What did Robin do on Lanternfish and at Cobalt Ledger?',
        turns: [],
      });
    }),
  );
  expect(answer.status).toBe(200);
  expect(answer.headers.get('cache-control')).toBe('no-store');
  expect(PublicChat2.textOf(answer)).toBe(
    'At Quillfeather Systems I shipped the payments queue. Failed payments fell to 0.6%.',
  );
  expect(answer.events.at(-1)).toEqual({ type: 'done', known: true });
  const [talk] = model.chats;
  expect(talk?.context).toContain('Failed payments fell to 0.6%.');
  expect(talk?.context).toContain('Quillfeather Systems');
  expect(talk?.context).toContain('Says "shipped" a lot.');
  expect(talk?.context).toContain('robin@example.com');
  // The technology summary counts the public project only.
  expect(talk?.context).toContain('- Next.js: 1 project. Latest: "Payments queue".');
  const prompt = `${talk?.instructions}\n${talk?.context}`;
  for (const secret of secrets) {
    expect(prompt).not.toContain(secret);
  }
});

test("a question that names a private project's technology gets no count of it", async () => {
  const model = Model2.fakeModel();
  model.answer({ text: 'I have not shared that. You can ask me directly.' });
  await run(
    model.layer,
    Effect.gen(function* () {
      yield* PublicChat2.fill;
      return yield* PublicChat2.ask(
        RoutesServer.askPublicRouteWith({ windows: VisitorLimit.visitorLimit() }),
        {
          question: 'How many projects has Robin used Elixir, Haskell or Next.js on?',
          turns: [],
        },
      );
    }),
  );
  const context = model.chats[0]?.context ?? '';
  expect(context).toContain('- Next.js: 1 project.');
  expect(context).toContain('- Elixir: no public project lists it.');
  expect(context).toContain('- Haskell: no public project lists it.');
  for (const secret of ['Lanternfish', 'Ledger sync', 'Elixir: 1', 'Haskell: 1', 'Next.js: 2']) {
    expect(context).not.toContain(secret);
  }
});

test('an answer the bank cannot give is marked unknown, and the earlier turns reach the model quoted in order', async () => {
  const model = Model2.fakeModel();
  model.answer({ text: 'I have not shared that. You can ask me directly.' });
  const answer = await run(
    model.layer,
    Effect.gen(function* () {
      yield* PublicChat2.fill;
      return yield* PublicChat2.ask(
        RoutesServer.askPublicRouteWith({ windows: VisitorLimit.visitorLimit() }),
        {
          question: 'What is your salary?',
          turns: [
            {
              question: 'Where do you work?',
              answer: 'At Quillfeather Systems.',
            },
          ],
        },
      );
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
  const model = Model2.fakeModel();
  const answer = await run(
    model.layer,
    Effect.gen(function* () {
      yield* editProfileServer.run(
        { name: 'Robin Vale', at },
        { db: yield* Database2.Database, actor: Actor.testActor },
      );
      return yield* PublicChat2.ask(
        RoutesServer.askPublicRouteWith({ windows: VisitorLimit.visitorLimit() }),
        {
          question: 'Hi?',
          turns: [],
        },
      );
    }),
  );
  expect(PublicChat2.textOf(answer)).toBe(PublicChat.emptyBankAnswer);
  expect(answer.events.at(-1)).toEqual({ type: 'done', known: false });
  expect(model.chats).toHaveLength(0);
});

test('a failed answer ends with a reason for the visitor that never quotes the model', async () => {
  const model = Model2.fakeModel();
  model.answer(
    { text: 'At Quillfeather I', failsWith: 'too-long' },
    { problem: 'busy' },
    { problem: 'over-budget' },
  );
  const route = RoutesServer.askPublicRouteWith({ windows: VisitorLimit.visitorLimit() });
  const [cut, busy, spent] = await run(
    model.layer,
    Effect.gen(function* () {
      yield* PublicChat2.fill;
      return [
        yield* PublicChat2.ask(route, { question: 'Tell me everything.', turns: [] }),
        yield* PublicChat2.ask(route, { question: 'And again?', turns: [] }),
        yield* PublicChat2.ask(route, { question: 'Once more?', turns: [] }),
      ];
    }),
  );
  // A spent budget rests the assistant, and names no sum to the visitor.
  expect(spent.events).toEqual([
    { type: 'failed', reason: 'The assistant is resting until the 1st of next month.' },
  ]);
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

test('an answer that ends with no finish reason sends its fragment, then fails, and is never done', async () => {
  const model = Model2.fakeModel();
  model.answer({ text: 'I led the', failsWith: 'no-answer' });
  const answer = await run(
    model.layer,
    Effect.gen(function* () {
      yield* PublicChat2.fill;
      return yield* PublicChat2.ask(
        RoutesServer.askPublicRouteWith({ windows: VisitorLimit.visitorLimit() }),
        {
          question: 'What did you lead?',
          turns: [],
        },
      );
    }),
  );
  expect(answer.events.at(-1)).toEqual({
    type: 'failed',
    reason: 'The AI could not answer just now. Try again in a minute.',
  });
  expect(answer.events.some((event) => event.type === 'done')).toBe(false);
});

test('with no model key the chat refuses before it reads anything', async () => {
  const answer = await run(
    Model2.ModelNotConnected,
    PublicChat2.ask(RoutesServer.askPublicRouteWith({ windows: VisitorLimit.visitorLimit() }), {
      question: 'Hi?',
      turns: [],
    }),
  );
  expect(answer.status).toBe(503);
  expect(JSON.parse(answer.body)).toEqual({
    reason: 'The chat is not connected.',
  });
});

/** Reads the status of the chat with one model. */
const status = (model: Layer.Layer<Model>) =>
  Effect.runPromise(
    RoutesServer.readPublicChatRoute
      .handle(HttpServerRequest.fromWeb(new Request('http://api.test/public/chat/status')))
      .pipe(
        Effect.map((response) => HttpServerResponse.toWeb(response)),
        Effect.flatMap((response) => Effect.promise(() => response.json())),
        Effect.provide(model),
      ),
  );

test('the status says whether the chat answers, and reads no information', async () => {
  expect(await status(Model2.fakeModel().layer)).toEqual({ connected: true });
  expect(await status(Model2.ModelNotConnected)).toEqual({ connected: false });
});
