import { expect, test } from 'bun:test';

import * as PublicChatContract from '@repo/chat/contract/public-chat';
import * as RoutesServer from '@repo/chat/runtime/routes.server';
import * as VisitorLimit from '@repo/chat/service/visitor-limit';
import * as PublicChat from '@repo/chat/testing/public-chat';
import * as Model2 from '@repo/model/service/model';
import * as Model3 from '@repo/model/testing/model';
import { Effect, Layer, Stream } from 'effect';
import { HttpServerRequest, HttpServerResponse } from 'effect/http';

/** Runs a test with a fresh database and the given model. */
const run = <A, E>(...args: Parameters<typeof PublicChat.withChat<A, E>>) =>
  Effect.runPromise(PublicChat.withChat(...args));

test('a question that is too long, empty, or past the last turn of a talk is refused', async () => {
  const model = Model3.fakeModel();
  const route = RoutesServer.askPublicRouteWith({ windows: VisitorLimit.visitorLimit() });
  const turn = { question: 'Q?', answer: 'A.' };
  const answers = await run(
    model.layer,
    Effect.all([
      PublicChat.ask(route, {
        question: 'x'.repeat(PublicChatContract.publicChatLimits.question + 1),
        turns: [],
      }),
      PublicChat.ask(route, { question: '', turns: [] }),
      PublicChat.ask(route, {
        question: 'Q?',
        turns: globalThis.Array.from({ length: 10 }, () => turn),
      }),
      PublicChat.ask(route, {
        question: 'Q?',
        turns: [{ question: 'Q?', answer: 'x'.repeat(2001) }],
      }),
      PublicChat.ask(route, { question: 'Q?', turns: [{ question: 'Q?', answer: '' }] }),
      PublicChat.ask(route, 'not an object'),
    ]),
  );
  expect(answers.map((answer) => answer.status)).toEqual([400, 400, 400, 400, 400, 400]);
  expect(model.chats).toHaveLength(0);
});

test('one visitor past the limit is refused with Retry-After, and another visitor still gets an answer', async () => {
  const model = Model3.fakeModel();
  const route = RoutesServer.askPublicRouteWith({
    windows: VisitorLimit.visitorLimit({ ...VisitorLimit.publicChatLimit, perVisitor: 2 }),
  });
  model.answer({ text: 'One.' }, { text: 'Two.' }, { text: 'Three.' });
  const [first, second, third, other] = await run(
    model.layer,
    Effect.gen(function* () {
      yield* PublicChat.fill;
      const question = { question: 'What did you ship?', turns: [] };
      return [
        yield* PublicChat.ask(route, question),
        yield* PublicChat.ask(route, question),
        yield* PublicChat.ask(route, question),
        yield* PublicChat.ask(route, question, '198.51.100.4'),
      ];
    }),
  );
  expect([first.status, second.status, third.status, other.status]).toEqual([200, 200, 429, 200]);
  expect(Number(third.headers.get('retry-after'))).toBeGreaterThan(0);
  expect(model.chats).toHaveLength(3);
});

/** Posts a raw body to the public chat, with or without a declared length. */
function post(body: BodyInit, headers: globalThis.Record<string, string> = {}) {
  return RoutesServer.askPublicRouteWith({ windows: VisitorLimit.visitorLimit() })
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
  const model = Model3.fakeModel();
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
  const quiet = Layer.succeed(Model2.Model)({
    connected: true,
    ask: () => Effect.die('unused'),
    chat: () => Stream.never,
  });
  const answer = await run(
    quiet,
    Effect.gen(function* () {
      yield* PublicChat.fill;
      return yield* PublicChat.ask(
        RoutesServer.askPublicRouteWith({
          windows: VisitorLimit.visitorLimit(),
          quietFor: '50 millis',
        }),
        {
          question: 'Hello?',
          turns: [],
        },
      );
    }),
  );
  expect(answer.events).toEqual([
    { type: 'failed', reason: 'The AI could not answer just now. Try again in a minute.' },
  ]);
});

test('the daily cap counts each question that reaches the model in the database, so the object still refuses past it after a sleep', async () => {
  const model = Model3.fakeModel();
  model.answer({ text: 'One.' }, { text: 'Two.' });
  const question = { question: 'What did you ship?', turns: [] };
  const statuses = await run(
    model.layer,
    Effect.gen(function* () {
      yield* PublicChat.fill;
      const first = yield* PublicChat.ask(
        RoutesServer.askPublicRouteWith({ windows: VisitorLimit.visitorLimit(), daily: 2 }),
        question,
      );
      // A sleep: the object builds a new route, on the same database.
      const restarted = RoutesServer.askPublicRouteWith({
        windows: VisitorLimit.visitorLimit(),
        daily: 2,
      });
      const second = yield* PublicChat.ask(restarted, question, '198.51.100.4');
      const third = yield* PublicChat.ask(restarted, question, '198.51.100.9');
      return {
        first: first.status,
        second: second.status,
        third: third.status,
        retry: third.headers.get('retry-after'),
      };
    }),
  );
  expect(statuses).toMatchObject({ first: 200, second: 200, third: 429 });
  expect(Number(statuses.retry)).toBeGreaterThan(0);
  expect(model.chats).toHaveLength(2);
});
