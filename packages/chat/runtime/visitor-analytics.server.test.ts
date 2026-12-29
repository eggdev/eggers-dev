import { expect, test } from 'bun:test';

import * as Conversations from '@repo/chat/repo/conversations';
import * as RoutesServer from '@repo/chat/runtime/routes.server';
import * as VisitorsRoutesServer from '@repo/chat/runtime/visitors-routes.server';
import * as OwnerCookie from '@repo/chat/service/owner-cookie';
import * as VisitorLimit from '@repo/chat/service/visitor-limit';
import { ChatTest } from '@repo/chat/testing/chat';
import * as PublicChat2 from '@repo/chat/testing/public-chat';
import { Actors } from '@repo/identity/service/actors';
import * as Actor from '@repo/identity/testing/actor';
import * as Spend from '@repo/model/service/spend';
import * as Model2 from '@repo/model/testing/model';
import * as Database2 from '@repo/sync/service/database';
import * as SessionEndedModule from '@repo/sync/types/session-ended';
import { ConfigProvider, Effect, Layer } from 'effect';
import { HttpServerRequest, HttpServerResponse } from 'effect/http';

const run = <A, E>(...args: Parameters<typeof PublicChat2.withChat<A, E>>) =>
  Effect.runPromise(PublicChat2.withChat(...args));

const callVisitorsRoute = (url: string) =>
  VisitorsRoutesServer.queryVisitorsRoute.handle(HttpServerRequest.fromWeb(new Request(url))).pipe(
    Effect.map((response) => HttpServerResponse.toWeb(response)),
    Effect.flatMap((response) =>
      Effect.promise(async () => ({
        status: response.status,
        setCookie: response.headers.get('set-cookie'),
        body: (await response.json()) as {
          summary: { total: number; unanswered: number; fitChecks: number; ownerTests: number };
          turns: ReadonlyArray<{ id: string; isOwner: boolean }>;
        },
      })),
    ),
  );

const callMarkOwnerRoute = (body: unknown) =>
  VisitorsRoutesServer.markVisitorOwnerRoute
    .handle(
      HttpServerRequest.fromWeb(
        new Request('https://eggers.dev/studio/query/visitors/owner', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
      ),
    )
    .pipe(
      Effect.map((response) => HttpServerResponse.toWeb(response)),
      Effect.flatMap((response) =>
        Effect.promise(async () => ({
          status: response.status,
          body: (await response.json()) as { updated?: number; reason?: string },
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
    ownerTests: 0,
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
    isOwner: false,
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

test('owner cookie issued by Studio routes automatically tags public chat turns as owner tests with context', async () => {
  const model = Model2.fakeModel();
  model.answer({ text: 'Shipped the payments queue.' }, { text: 'Shipped the payments queue.' });
  const route = RoutesServer.askPublicRouteWith({ windows: VisitorLimit.visitorLimit() });
  const envLayer = ConfigProvider.layer(
    ConfigProvider.fromEnv({ env: { OWNER_COOKIE_SECRET: 'super-secret-key' } }),
  );
  const spendLayer = Layer.succeed(Spend.ModelSpend)(Spend.memorySpend());

  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* PublicChat2.fill;

      // Studio spend on HTTPS sets Secure eggers_owner cookie; localhost omits Secure.
      const spendHttps = yield* RoutesServer.readModelSpendRoute
        .handle(HttpServerRequest.fromWeb(new Request('https://eggers.dev/studio/chat/spend')))
        .pipe(Effect.map((response) => HttpServerResponse.toWeb(response)));
      const spendLocal = yield* RoutesServer.readModelSpendRoute
        .handle(HttpServerRequest.fromWeb(new Request('http://localhost:5173/studio/chat/spend')))
        .pipe(Effect.map((response) => HttpServerResponse.toWeb(response)));
      const visitorsRes = yield* callVisitorsRoute('https://eggers.dev/studio/query/visitors');

      const cookieHeader = spendHttps.headers.get('set-cookie') ?? '';
      const ownerToken = OwnerCookie.extractOwnerCookie(cookieHeader.split(';')[0]) ?? '';

      yield* PublicChat2.ask(route, { question: 'Owner test question', turns: [] }, '203.0.113.1', {
        'x-owner-cookie': ownerToken,
        'x-visitor-location': 'San Francisco, CA, US',
        'x-visitor-org': 'Cloudflare Inc.',
        'x-visitor-source': 'nous',
      });
      yield* PublicChat2.ask(
        route,
        { question: 'Visitor question with bad cookie', turns: [] },
        '203.0.113.2',
        {
          'x-owner-cookie': 'v1.9999999999.forged',
          'x-visitor-location': 'London, GB',
          'x-visitor-org': 'BT',
          'x-visitor-source': 'hn',
        },
      );

      const db = yield* Database2.Database;
      const visitorsOnly = yield* Conversations.listPublicTurns(db, Actor.testActor.organizationId);
      const ownerOnly = yield* Conversations.listPublicTurns(db, Actor.testActor.organizationId, {
        filter: 'owner',
      });
      return {
        spendHttpsCookie: cookieHeader,
        spendLocalCookie: spendLocal.headers.get('set-cookie') ?? '',
        visitorsCookie: visitorsRes.setCookie ?? '',
        visitorsOnly,
        ownerOnly,
      };
    }).pipe(Effect.provide(Layer.mergeAll(ChatTest(), model.layer, spendLayer, envLayer))),
  );

  expect(result.spendHttpsCookie).toContain('eggers_owner=v1.');
  expect(result.spendHttpsCookie).toContain('; Secure');
  expect(result.spendLocalCookie).toContain('eggers_owner=v1.');
  expect(result.spendLocalCookie).not.toContain('; Secure');
  expect(result.visitorsCookie).toContain('eggers_owner=v1.');

  expect(result.visitorsOnly.summary).toMatchObject({ total: 1, ownerTests: 1 });
  expect(result.visitorsOnly.turns).toHaveLength(1);
  expect(result.visitorsOnly.turns[0]).toMatchObject({
    question: 'Visitor question with bad cookie',
    isOwner: false,
    location: 'London, GB',
    org: 'BT',
    source: 'hn',
  });
  expect(result.ownerOnly.turns).toHaveLength(1);
  expect(result.ownerOnly.turns[0]).toMatchObject({
    question: 'Owner test question',
    isOwner: true,
    location: 'San Francisco, CA, US',
    org: 'Cloudflare Inc.',
    source: 'nous',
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

test('GET /studio/query/visitors and POST /studio/query/visitors/owner require owner auth and support owner filtering/toggling', async () => {
  const unauthLayer = Layer.merge(
    ChatTest(),
    Layer.succeed(Actors)({
      fromHeaders: () =>
        Effect.die(
          new SessionEndedModule.SessionEnded({
            code: SessionEndedModule.sessionEndedCode,
          }),
        ),
    }),
  );
  const unauthenticated = await Effect.runPromise(
    Effect.all([
      callVisitorsRoute('http://studio.local/studio/query/visitors'),
      callMarkOwnerRoute({ visitor: '112233', isOwner: true }),
    ]).pipe(Effect.provide(unauthLayer)),
  );
  expect(unauthenticated[0].status).toBe(401);
  expect(unauthenticated[1].status).toBe(401);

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

      const all = yield* callVisitorsRoute('http://studio.local/studio/query/visitors');
      const unanswered = yield* callVisitorsRoute(
        'http://studio.local/studio/query/visitors?filter=unanswered',
      );
      const fitChecks = yield* callVisitorsRoute(
        'http://studio.local/studio/query/visitors?filter=fit-checks&sinceMs=1700000050000&limit=1',
      );

      const badBody = yield* callMarkOwnerRoute({ isOwner: true });
      const marked = yield* callMarkOwnerRoute({ visitor: '112233', isOwner: true });
      const afterMarkDefault = yield* callVisitorsRoute(
        'http://studio.local/studio/query/visitors',
      );
      const afterMarkOwner = yield* callVisitorsRoute(
        'http://studio.local/studio/query/visitors?filter=owner',
      );
      const afterMarkIncluded = yield* callVisitorsRoute(
        'http://studio.local/studio/query/visitors?includeOwner=1',
      );

      return {
        all,
        unanswered,
        fitChecks,
        badBody,
        marked,
        afterMarkDefault,
        afterMarkOwner,
        afterMarkIncluded,
      };
    }).pipe(
      Effect.provide(
        Layer.merge(ChatTest(), ConfigProvider.layer(ConfigProvider.fromEnv({ env: {} }))),
      ),
    ),
  );

  expect(authorized.all.status).toBe(200);
  expect(authorized.all.setCookie).toBeNull();
  expect(authorized.all.body.summary).toMatchObject({
    total: 2,
    unanswered: 1,
    fitChecks: 1,
    ownerTests: 0,
  });
  expect(authorized.all.body.turns.map((turn) => turn.id)).toEqual(['v-2', 'v-1']);
  expect(authorized.unanswered.body.turns.map((turn) => turn.id)).toEqual(['v-1']);
  expect(authorized.fitChecks.body.turns.map((turn) => turn.id)).toEqual(['v-2']);

  expect(authorized.badBody.status).toBe(400);
  expect(authorized.marked).toEqual({ status: 200, body: { updated: 1 } });
  expect(authorized.afterMarkDefault.body.summary).toMatchObject({ total: 1, ownerTests: 1 });
  expect(authorized.afterMarkDefault.body.turns.map((t) => t.id)).toEqual(['v-2']);
  expect(authorized.afterMarkOwner.body.turns.map((t) => t.id)).toEqual(['v-1']);
  expect(authorized.afterMarkIncluded.body.turns.map((t) => t.id)).toEqual(['v-2', 'v-1']);
});
