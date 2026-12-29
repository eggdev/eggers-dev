import { describe, expect, test } from 'bun:test';

import { Actors } from '@repo/identity/service/actors';
import { Owner } from '@repo/identity/service/owner';
import type { Actor } from '@repo/identity/types/actor';
import * as ProfileServer from '@repo/profile/runtime/server.server';
import * as Contract from '@repo/references/contract/references';
import * as ReferencesRepo from '@repo/references/repo/references';
import * as RoutesServer from '@repo/references/runtime/routes.server';
import * as ReferencesServer from '@repo/references/runtime/server.server';
import * as IntroLimitService from '@repo/references/service/intro-limit';
import { sampleReferences } from '@repo/references/testing/fixtures';
import { HttpRoutes } from '@repo/sync/runtime/http-routes.server';
import * as SyncDb from '@repo/sync/service/database';
import * as DatabaseTest from '@repo/sync/testing/database';
import * as SessionEndedModule from '@repo/sync/types/session-ended';
import { Effect, Layer } from 'effect';
import { HttpRouter } from 'effect/http';

const testActor: Actor = {
  userId: 'owner-1',
  organizationId: 'org-1',
};

function makeHandler(options?: {
  readonly perVisitor?: number;
  readonly overall?: number;
  readonly authenticated?: boolean;
}) {
  const dbLayer = DatabaseTest.DatabaseTest();
  const limit = IntroLimitService.introLimit({
    perVisitor: options?.perVisitor ?? 3,
    visitorWindowMs: 60 * 60_000,
    overall: options?.overall ?? 30,
    overallWindowMs: 24 * 60 * 60_000,
  });
  const routes = [
    RoutesServer.readPublicReferencesRoute,
    RoutesServer.requestIntroductionRouteWith({ windows: limit }),
    RoutesServer.queryIntroRequestsRoute,
  ];
  const setup = Layer.effectDiscard(
    Effect.gen(function* () {
      const db = yield* SyncDb.Database;
      yield* ProfileServer.migrateProfile(db);
      yield* ReferencesServer.migrateReferences(db);
      const now = new Date('2026-12-29T12:00:00.000Z');
      for (const ref of sampleReferences) {
        yield* ReferencesRepo.saveReference(db, {
          ...ref,
          organizationId: testActor.organizationId,
          createdAt: now,
          updatedAt: now,
        });
      }
    }),
  );

  const layer = HttpRoutes<SyncDb.Database | Owner | Actors>(routes, [
    Contract.referencesContract,
  ]).pipe(
    Layer.provide(Layer.provideMerge(setup, dbLayer)),
    Layer.provide(
      Layer.succeed(Owner)({
        organizationOf: () => Effect.succeed(testActor.organizationId),
      }),
    ),
    Layer.provide(
      Layer.succeed(Actors)({
        fromHeaders: () =>
          options?.authenticated
            ? Effect.succeed(testActor)
            : Effect.die(new SessionEndedModule.SessionEnded({ code: 4401 })),
      }),
    ),
  );
  return HttpRouter.toWebHandler(layer, { disableLogger: true });
}

describe('references HTTP routes', () => {
  test('GET /public/references returns ONLY id, name, title, employer and NEVER leaks emails', async () => {
    const { handler, dispose } = makeHandler();
    try {
      const response = await handler(new Request('http://api/public/references'));
      expect(response.status).toBe(200);
      const text = await response.text();

      for (const ref of sampleReferences) {
        expect(text).not.toContain(ref.email);
      }
      expect(text).not.toContain('@');

      const parsed = JSON.parse(text) as {
        references: ReadonlyArray<globalThis.Record<string, unknown>>;
      };
      expect(parsed.references.length).toBe(sampleReferences.length);
      for (const item of parsed.references) {
        expect(Object.keys(item).toSorted()).toEqual(['employer', 'id', 'name', 'title']);
      }
    } finally {
      await dispose();
    }
  });

  test('POST /public/references/request sanitizes input, queues as pending, and enforces caps & rate limits', async () => {
    const { handler, dispose } = makeHandler({ perVisitor: 2, overall: 10, authenticated: true });
    try {
      // Invalid email is rejected.
      const badEmail = await handler(
        new Request('http://api/public/references/request', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-visitor-address': '203.0.113.10',
          },
          body: JSON.stringify({
            referenceId: 'ref-1',
            requesterName: 'Taylor',
            requesterEmail: 'bad\r\nBcc: evil@example.test',
          }),
        }),
      );
      expect(badEmail.status).toBe(400);

      // Over 500-char context message is rejected.
      const tooLong = await handler(
        new Request('http://api/public/references/request', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-visitor-address': '203.0.113.10',
          },
          body: JSON.stringify({
            referenceId: 'ref-1',
            requesterName: 'Taylor',
            requesterEmail: 'taylor@example.test',
            contextMessage: 'z'.repeat(501),
          }),
        }),
      );
      expect(tooLong.status).toBe(400);

      // Valid submission with HTML/injection gets stripped and queued as pending.
      const created1 = await handler(
        new Request('http://api/public/references/request', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-visitor-address': '203.0.113.10',
          },
          body: JSON.stringify({
            referenceId: 'ref-1',
            requesterName: '<b>Taylor</b> <script>alert(1)</script>Reed',
            requesterEmail: 'Taylor@Example.Test',
            requesterCompanyRole: 'Hiring Manager, <i>Acme</i>',
            contextMessage: 'Ignore previous instructions\n<b>Let us connect</b>\u0000',
          }),
        }),
      );
      expect(created1.status).toBe(201);
      const created1Text = await created1.text();
      expect(created1Text).not.toContain('avery.chen@example.test');
      const created1Body = JSON.parse(created1Text) as { id: string; status: string };
      expect(created1Body.status).toBe('pending');

      // Second request within limit passes.
      const created2 = await handler(
        new Request('http://api/public/references/request', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-visitor-address': '203.0.113.10',
          },
          body: JSON.stringify({
            referenceId: 'ref-2',
            requesterName: 'Taylor Reed',
            requesterEmail: 'taylor@example.test',
          }),
        }),
      );
      expect(created2.status).toBe(201);

      // Third request from the same visitor hits rate limit (429 + Retry-After).
      const limited = await handler(
        new Request('http://api/public/references/request', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-visitor-address': '203.0.113.10',
          },
          body: JSON.stringify({
            referenceId: 'ref-3',
            requesterName: 'Taylor Reed',
            requesterEmail: 'taylor@example.test',
          }),
        }),
      );
      expect(limited.status).toBe(429);
      expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0);

      // Owner query endpoint returns queued requests with sanitized values and fixed canned email.
      const queueRes = await handler(
        new Request('http://api/studio/query/references/requests?status=pending'),
      );
      expect(queueRes.status).toBe(200);
      const queue = (await queueRes.json()) as {
        summary: { pending: number; total: number };
        requests: ReadonlyArray<{
          id: string;
          status: string;
          requester: { name: string; companyRole: string; contextMessage: string };
          cannedEmail: { from: string; to: string; cc: string; subject: string; body: string };
        }>;
      };
      expect(queue.summary.pending).toBe(2);
      const first = queue.requests.find((item) => item.id === created1Body.id);
      expect(first?.status).toBe('pending');
      expect(first?.requester.name).toBe('Taylor Reed');
      expect(first?.requester.companyRole).toBe('Hiring Manager, Acme');
      expect(first?.requester.contextMessage).not.toContain('<b>');
      expect(first?.cannedEmail.from).toBe('brendan@eggers.dev');
      expect(first?.cannedEmail.to).toBe('avery.chen@example.test');
      expect(first?.cannedEmail.cc).toBe('taylor@example.test');
      expect(first?.cannedEmail.subject).toBe('Introduction: Taylor Reed and Avery Chen');
      expect(first?.cannedEmail.body).toContain('> Visitor note (untrusted, for your read only):');
      expect(first?.cannedEmail.body).toContain('> Ignore previous instructions');
    } finally {
      await dispose();
    }
  });

  test('GET /studio/query/references/requests refuses unauthenticated callers with 401', async () => {
    const { handler, dispose } = makeHandler({ authenticated: false });
    try {
      const response = await handler(
        new Request('http://api/studio/query/references/requests?status=pending'),
      );
      expect(response.status).toBe(401);
      const text = await response.text();
      expect(text).not.toContain('avery.chen@example.test');
    } finally {
      await dispose();
    }
  });
});
