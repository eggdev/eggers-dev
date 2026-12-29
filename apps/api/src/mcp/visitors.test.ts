import { expect, test } from 'bun:test';

import { BunHttpServer } from '@effect/platform-bun';
import * as Github from '@repo/bank/testing/github';
import { Owner } from '@repo/identity/service/owner';
import { ServiceTokens } from '@repo/identity/service/service-tokens';
import * as Actor from '@repo/identity/testing/actor';
import * as Jobs from '@repo/jobs/testing/jobs';
import * as Spend from '@repo/model/service/spend';
import * as Decision from '@repo/model/testing/decision';
import * as Model2 from '@repo/model/testing/model';
import * as Database3 from '@repo/sync/testing/database';
import { Effect, Layer } from 'effect';

import * as Server from '@/server';
import * as Mcp from '@/test/mcp';
import * as Socket from '@/test/socket';

test('list_visitor_chats MCP tool returns recorded public chat turns with summary and filters', async () => {
  const model = Model2.fakeModel();
  model.answer(
    { text: 'I have not shared that. Ask me directly.' },
    { text: 'Strong fit.\n\nDirect distributed systems match.' },
  );

  const serverLayer = Server.api(Database3.DatabaseTest()).pipe(
    Layer.provide(Actor.ActorsTest()),
    Layer.provide(
      Layer.succeed(ServiceTokens)({
        actorFor: () => Effect.succeed(Actor.testActor),
      }),
    ),
    Layer.provide(Jobs.JobBoardsTest()),
    Layer.provide(Github.GithubSourceTest()),
    Layer.provide(model.layer),
    Layer.provide(Decision.DecisionModelNotConnected),
    Layer.provide(Layer.succeed(Spend.ModelSpend)(Spend.memorySpend())),
    Layer.provide(
      Layer.succeed(Owner)({
        organizationOf: () => Effect.succeed(Actor.testActor.organizationId),
      }),
    ),
    Layer.provideMerge(BunHttpServer.layerTest),
  );

  const out = await Effect.runPromise(
    Effect.gen(function* () {
      const base = yield* Socket.syncUrl.pipe(
        Effect.map((url) => url.replace('ws', 'http').replace(/\/sync$/u, '')),
      );
      const send = Mcp.mcpCaller(base, {});

      const toolsRes = yield* send({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
      const initial = yield* Mcp.callTool(send, 2, 'list_visitor_chats');

      // Populate public profile and bank via MCP so /public/chat answers with the model.
      yield* Mcp.callTool(send, 3, 'update_profile', {
        name: 'Morgan Rivera',
        headline: 'Principal Systems Engineer',
      });
      yield* Mcp.callTool(send, 4, 'manage_project', {
        operation: 'add',
        name: 'Queue Router',
        action: 'Built SQLite-backed queues.',
      });

      const askPublic = (
        question: string,
        visitor: string,
        extra: globalThis.Record<string, string> = {},
      ) =>
        Effect.promise(async () => {
          const response = await fetch(new URL('/public/chat', base), {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-visitor-address': visitor,
              ...extra,
            },
            body: JSON.stringify({ question, turns: [] }),
          });
          await response.text();
          return response.status;
        });

      const status1 = yield* askPublic('Do you do advisory work?', '203.0.113.10', {
        'x-visitor-location': 'San Francisco, CA, US',
        'x-visitor-org': 'Nous Research',
        'x-visitor-source': 'nous',
      });
      const status2 = yield* askPublic('Principal Distributed Systems JD', '198.51.100.20');

      const all = yield* Mcp.callTool(send, 5, 'list_visitor_chats');
      const turns = all.data['turns'] as ReadonlyArray<{
        id: string;
        visitorLabel: string;
        askedAt: number;
        question: string;
        location: string;
        org: string;
        source: string;
        isOwner: boolean;
      }>;
      const latestAskedAt = turns[0]?.askedAt ?? 0;
      const advisoryTurn = turns.find((turn) => turn.question === 'Do you do advisory work?');

      const unanswered = yield* Mcp.callTool(send, 6, 'list_visitor_chats', {
        filter: 'unanswered',
      });
      const fitChecks = yield* Mcp.callTool(send, 7, 'list_visitor_chats', {
        filter: 'fit-checks',
        sinceMs: latestAskedAt,
        limit: 10,
      });

      const markedOwner = yield* Mcp.callTool(send, 8, 'mark_visitor_owner', {
        visitor: advisoryTurn?.visitorLabel,
        isOwner: true,
      });
      const afterMarkDefault = yield* Mcp.callTool(send, 9, 'list_visitor_chats');
      const afterMarkIncluded = yield* Mcp.callTool(send, 10, 'list_visitor_chats', {
        includeOwner: true,
      });
      const ownerOnly = yield* Mcp.callTool(send, 11, 'list_visitor_chats', {
        filter: 'owner',
      });
      const unmarkedOwner = yield* Mcp.callTool(send, 12, 'mark_visitor_owner', {
        turnId: advisoryTurn?.id,
        isOwner: false,
      });

      const badFilter = yield* Mcp.callTool(send, 13, 'list_visitor_chats', { filter: 'bogus' });
      const badLimit = yield* Mcp.callTool(send, 14, 'list_visitor_chats', { limit: 101 });
      const badSince = yield* Mcp.callTool(send, 15, 'list_visitor_chats', { sinceMs: -5 });
      const badInclude = yield* Mcp.callTool(send, 16, 'list_visitor_chats', {
        includeOwner: 'yes',
      });
      const badMarkNoTarget = yield* Mcp.callTool(send, 17, 'mark_visitor_owner', {
        isOwner: true,
      });
      const badMarkFlag = yield* Mcp.callTool(send, 18, 'mark_visitor_owner', {
        visitor: '123456',
        isOwner: 'yes',
      });

      return {
        toolsRes,
        initial,
        status1,
        status2,
        all,
        unanswered,
        fitChecks,
        markedOwner,
        afterMarkDefault,
        afterMarkIncluded,
        ownerOnly,
        unmarkedOwner,
        badFilter,
        badLimit,
        badSince,
        badInclude,
        badMarkNoTarget,
        badMarkFlag,
      };
    }).pipe(Effect.provide(serverLayer)),
  );

  const tools = (
    (out.toolsRes.body?.['result'] as { tools?: ReadonlyArray<{ name: string }> } | undefined)
      ?.tools ?? []
  ).map((tool) => tool.name);
  expect(tools).toContain('list_visitor_chats');
  expect(tools).toContain('mark_visitor_owner');
  expect(out.initial.isError).toBe(false);
  expect(out.initial.data['summary']).toEqual({
    total: 0,
    last7Days: 0,
    unanswered: 0,
    fitChecks: 0,
    uniqueVisitors: 0,
    ownerTests: 0,
  });
  expect(out.status1).toBe(200);
  expect(out.status2).toBe(200);

  expect(out.all.isError).toBe(false);
  expect(out.all.data['summary']).toEqual({
    total: 2,
    last7Days: 2,
    unanswered: 1,
    fitChecks: 1,
    uniqueVisitors: 2,
    ownerTests: 0,
  });
  expect(
    (out.all.data['turns'] as ReadonlyArray<{ question: string }>).map((turn) => turn.question),
  ).toEqual(['Principal Distributed Systems JD', 'Do you do advisory work?']);
  expect((out.all.data['turns'] as ReadonlyArray<unknown>)[1]).toMatchObject({
    isOwner: false,
    location: 'San Francisco, CA, US',
    org: 'Nous Research',
    source: 'nous',
  });
  expect(
    (out.unanswered.data['turns'] as ReadonlyArray<{ question: string }>).map(
      (turn) => turn.question,
    ),
  ).toEqual(['Do you do advisory work?']);
  expect(
    (out.fitChecks.data['turns'] as ReadonlyArray<{ question: string; fitVerdict: string }>).map(
      (turn) => [turn.question, turn.fitVerdict],
    ),
  ).toEqual([['Principal Distributed Systems JD', 'strong']]);

  expect(out.markedOwner.isError).toBe(false);
  expect(out.markedOwner.data).toEqual({ updated: 1, isOwner: true });
  expect(out.afterMarkDefault.data['summary']).toEqual({
    total: 1,
    last7Days: 1,
    unanswered: 0,
    fitChecks: 1,
    uniqueVisitors: 1,
    ownerTests: 1,
  });
  expect(
    (out.afterMarkDefault.data['turns'] as ReadonlyArray<{ question: string }>).map(
      (turn) => turn.question,
    ),
  ).toEqual(['Principal Distributed Systems JD']);
  expect(out.afterMarkIncluded.data['turns']).toHaveLength(2);
  expect(
    (out.ownerOnly.data['turns'] as ReadonlyArray<{ question: string; isOwner: boolean }>).map(
      (turn) => [turn.question, turn.isOwner],
    ),
  ).toEqual([['Do you do advisory work?', true]]);
  expect(out.unmarkedOwner.data).toEqual({ updated: 1, isOwner: false });

  expect(out.badFilter.isError).toBe(true);
  expect(out.badLimit.isError).toBe(true);
  expect(out.badSince.isError).toBe(true);
  expect(out.badInclude.isError).toBe(true);
  expect(out.badMarkNoTarget.isError).toBe(true);
  expect(out.badMarkFlag.isError).toBe(true);
});
