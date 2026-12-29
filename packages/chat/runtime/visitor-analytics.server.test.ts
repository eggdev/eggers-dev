import { expect, test } from 'bun:test';

import * as Conversations from '@repo/chat/repo/conversations';
import * as RoutesServer from '@repo/chat/runtime/routes.server';
import * as VisitorLimit from '@repo/chat/service/visitor-limit';
import { ChatTest } from '@repo/chat/testing/chat';
import * as PublicChat2 from '@repo/chat/testing/public-chat';
import { Actors } from '@repo/identity/service/actors';
import * as Actor from '@repo/identity/testing/actor';
import * as Model2 from '@repo/model/testing/model';
import * as Database2 from '@repo/sync/service/database';
import * as SessionEndedModule from '@repo/sync/types/session-ended';
import { Effect, Layer } from 'effect';
import { HttpServerRequest, HttpServerResponse } from 'effect/http';

const run = <A, E>(...args: Parameters<typeof PublicChat2.withChat<A, E>>) =>
  Effect.runPromise(PublicChat2.withChat(...args));

const callVisitorsRoute = (url: string) =>
  RoutesServer.queryVisitorsRoute.handle(HttpServerRequest.fromWeb(new Request(url))).pipe(
    Effect.map((response) => HttpServerResponse.toWeb(response)),
    Effect.flatMap((response) =>
      Effect.promise(async () => ({
        status: response.status,
        body: (await response.json()) as {
          summary: { total: number; unanswered: number; fitChecks: number };
          turns: ReadonlyArray<{ id: string }>;
        },
      })),
    ),
  );

test('askPublicRouteWith records answered, unanswered, fit-check, and failed turns with hashed visitor IDs', async () => {
  const model = Model2.fakeModel();
  model.answer(
    { text: 'At Quillfeather Systems I shipped the payments queue.' },
    { text: 'I have not shared that. Ask me directly.' },
    { text: 'Partial fit — clarify gaps first.\n\nMatched payments scale; missing Go.' },
    { text: 'Partial fragment', failsWith: 'busy' },
  );
  const route = RoutesServer.askPublicRouteWith({ windows: VisitorLimit.visitorLimit() });
  const rawIp = '203.0.113.42';
  const result = await run(
    model.layer,
    Effect.gen(function* () {
      yield* PublicChat2.fill;
      yield* PublicChat2.ask(
        route,
        { question: 'What did you build at Quillfeather?', turns: [] },
        rawIp,
      );
      yield* PublicChat2.ask(
        route,
        {
          question: 'What is your desired salary?',
          turns: [{ question: 'Hi', answer: 'Hello' }],
        },
        rawIp,
      );
      yield* PublicChat2.ask(
        route,
        { question: 'Staff Go + Payments role JD', turns: [] },
        '198.51.100.9',
      );
      yield* PublicChat2.ask(route, { question: 'Will this fail?', turns: [] }, '198.51.100.9');
      const db = yield* Database2.Database;
      const expectedHash = yield* VisitorLimit.visitorHashOf(rawIp);
      const stored = yield* Conversations.listPublicTurns(db, Actor.testActor.organizationId);
      return { stored, expectedHash };
    }),
  );

  expect(result.stored.summary).toEqual({
    total: 4,
    last7Days: 4,
    unanswered: 1,
    fitChecks: 1,
    uniqueVisitors: 2,
  });
  const byQuestion = new Map(result.stored.turns.map((turn) => [turn.question, turn]));
  const answered = byQuestion.get('What did you build at Quillfeather?');
  expect(answered).toMatchObject({
    visitor: result.expectedHash,
    visitorLabel: result.expectedHash.slice(0, 6),
    turnIndex: 0,
    known: true,
    fitVerdict: '',
    status: 'answered',
  });
  expect(answered?.visitor).not.toContain(rawIp);

  expect(byQuestion.get('What is your desired salary?')).toMatchObject({
    turnIndex: 1,
    known: false,
    fitVerdict: '',
    status: 'answered',
  });
  expect(byQuestion.get('Staff Go + Payments role JD')).toMatchObject({
    known: true,
    fitVerdict: 'partial',
    status: 'answered',
  });
  expect(byQuestion.get('Will this fail?')).toMatchObject({
    answer: 'Partial fragment',
    known: false,
    fitVerdict: '',
    status: 'failed',
  });
});

test('a database write error while recording a turn never aborts the visitor stream', async () => {
  const model = Model2.fakeModel();
  model.answer({ text: 'Shipped the payments queue.' });
  const route = RoutesServer.askPublicRouteWith({ windows: VisitorLimit.visitorLimit() });
  const answer = await run(
    model.layer,
    Effect.gen(function* () {
      yield* PublicChat2.fill;
      const db = yield* Database2.Database;
      yield* db.unsafe('DROP TABLE public_chat_turns');
      return yield* PublicChat2.ask(route, { question: 'What did you ship?', turns: [] });
    }),
  );

  expect(answer.status).toBe(200);
  expect(PublicChat2.textOf(answer)).toBe('Shipped the payments queue.');
  expect(answer.events.at(-1)).toEqual({ type: 'done', known: true });
});

test('GET /studio/query/visitors requires owner auth and honors filter, sinceMs, and limit', async () => {
  const unauthenticated = await Effect.runPromise(
    RoutesServer.queryVisitorsRoute
      .handle(HttpServerRequest.fromWeb(new Request('http://studio.local/studio/query/visitors')))
      .pipe(
        Effect.map((response) => HttpServerResponse.toWeb(response)),
        Effect.flatMap((response) =>
          Effect.promise(async () => ({
            status: response.status,
            body: (await response.json()) as { reason: string },
          })),
        ),
        Effect.provide(
          Layer.merge(
            ChatTest(),
            Layer.succeed(Actors)({
              fromHeaders: () =>
                Effect.die(
                  new SessionEndedModule.SessionEnded({
                    code: SessionEndedModule.sessionEndedCode,
                  }),
                ),
            }),
          ),
        ),
      ),
  );
  expect(unauthenticated.status).toBe(401);

  const authorized = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      yield* Conversations.recordPublicTurn(db, {
        id: 'v-1',
        organizationId: Actor.testActor.organizationId,
        visitor: '112233445566',
        askedAt: 1_700_000_000_000,
        turnIndex: 0,
        question: 'Question 1',
        answer: 'I have not shared that.',
        known: false,
        fitVerdict: '',
        latencyMs: 500,
        status: 'answered',
      });
      yield* Conversations.recordPublicTurn(db, {
        id: 'v-2',
        organizationId: Actor.testActor.organizationId,
        visitor: 'aabbccddeeff',
        askedAt: 1_700_000_100_000,
        turnIndex: 0,
        question: 'Question 2',
        answer: 'Strong fit.\n\nDirect match.',
        known: true,
        fitVerdict: 'strong',
        latencyMs: 1800,
        status: 'answered',
      });
      return {
        all: yield* callVisitorsRoute('http://studio.local/studio/query/visitors'),
        unanswered: yield* callVisitorsRoute(
          'http://studio.local/studio/query/visitors?filter=unanswered',
        ),
        fitChecks: yield* callVisitorsRoute(
          'http://studio.local/studio/query/visitors?filter=fit-checks&sinceMs=1700000050000&limit=1',
        ),
      };
    }).pipe(Effect.provide(ChatTest())),
  );

  expect(authorized.all.status).toBe(200);
  expect(authorized.all.body.summary).toMatchObject({ total: 2, unanswered: 1, fitChecks: 1 });
  expect(authorized.all.body.turns.map((turn) => turn.id)).toEqual(['v-2', 'v-1']);
  expect(authorized.unanswered.body.turns.map((turn) => turn.id)).toEqual(['v-1']);
  expect(authorized.fitChecks.body.turns.map((turn) => turn.id)).toEqual(['v-2']);
});
