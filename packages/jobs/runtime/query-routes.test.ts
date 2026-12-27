import { expect, test } from 'bun:test';

import { Actors } from '@repo/identity/service/actors';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import * as BoardSearch from '@repo/jobs/contract/board-search';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as JobAlerts from '@repo/jobs/jobs/job-alerts';
import * as BoardOpenings from '@repo/jobs/repo/board-openings';
import * as Server from '@repo/jobs/runtime/server.server';
import * as Clocks from '@repo/jobs/testing/clocks';
import * as JobsModule from '@repo/jobs/testing/jobs';
import * as Query from '@repo/jobs/types/studio-query';
import * as Fields from '@repo/sync/contract/fields';
import { HttpRoutes } from '@repo/sync/runtime/http-routes.server';
import * as DatabaseModule from '@repo/sync/service/database';
import * as EventLogModule from '@repo/sync/service/event-log';
import type { RouteServicesOf } from '@repo/sync/service/routes';
import * as SessionEndedModule from '@repo/sync/types/session-ended';
import { Clock, Effect, Layer, Schema, Stream } from 'effect';
import { HttpRouter } from 'effect/http';

const seed = Layer.effectDiscard(
  Effect.gen(function* () {
    const db = yield* DatabaseModule.Database;
    yield* db.unsafe(`INSERT INTO jobs_jobs
    (organization_id, id, company, title, posting, source, stage, found_at, updated_at)
    VALUES ('org-a', 'one', 'Fernwick', 'Engineer', 'Robotics control', 'typed', 'Offer', 1500, 1500),
           ('org-a', 'two', 'Fernwick', 'Engineer', 'Robotics control', 'typed', 'Applied', 1500, 1500),
           ('org-b', 'secret', 'Fernwick', 'Other engineer', 'Robotics control', 'typed', 'Offer', 1800, 1800)`);
    yield* db.unsafe(`INSERT INTO jobs_contacts (organization_id, id, job_id, name, created_at, updated_at)
    VALUES ('org-a', 'contact', 'one', 'Kai', 1000, 1000)`);
    const now = Date.parse('2026-12-22T00:00:00.000Z');
    yield* BoardOpenings.replaceBoardOpenings(db, {
      organizationId: 'org-a',
      board: { provider: 'ashby', eu: false, name: 'fernwick', postingId: '' },
      boardUrl: 'https://jobs.ashbyhq.com/fernwick',
      companyName: 'Fernwick',
      openings: [
        {
          postingId: 'op-1',
          title: 'Robotics Engineer 1',
          place: 'Remote',
          department: 'Engineering',
          workplace: 'Remote',
          postedAt: new Date(now - 3_600_000).toISOString(),
          pay: '$200k',
          url: 'https://jobs.ashbyhq.com/fernwick/op-1',
        },
        {
          postingId: 'op-2',
          title: 'Robotics Engineer 2',
          place: 'Remote',
          department: 'Engineering',
          workplace: 'Remote',
          postedAt: new Date(now - 7_200_000).toISOString(),
          pay: '$210k',
          url: 'https://jobs.ashbyhq.com/fernwick/op-2',
        },
        {
          postingId: 'op-3',
          title: 'Robotics Engineer 3',
          place: 'Remote',
          department: 'Engineering',
          workplace: 'Remote',
          postedAt: new Date(now - 10_800_000).toISOString(),
          pay: '$220k',
          url: 'https://jobs.ashbyhq.com/fernwick/op-3',
        },
      ],
      checkedAt: new Date(now),
      now,
    });
  }),
);

const actors = Layer.succeed(Actors)({
  fromHeaders: (headers) =>
    headers['x-test-owner'] === 'allowed'
      ? Effect.succeed({ userId: 'owner', organizationId: 'org-a' })
      : Effect.die(new SessionEndedModule.SessionEnded({ code: 4401 })),
});

test('query routes match through the HTTP router, authenticate, paginate, and keep postings on detail reads', async () => {
  const app = HttpRoutes<RouteServicesOf<typeof Server.jobsServer.routes>>(
    Server.jobsServer.routes,
    [Jobs.jobsContract],
  ).pipe(
    Layer.provide(actors),
    Layer.provide(seed.pipe(Layer.provideMerge(JobsModule.JobsTest()))),
  );
  const web = HttpRouter.toWebHandler(app, { disableLogger: true });
  const read = (path: string, allowed = true) =>
    web.handler(
      new Request(`http://studio.test${path}`, {
        headers: allowed ? { 'x-test-owner': 'allowed' } : {},
      }),
    );
  try {
    const visitor = await read('/studio/query/jobs', false);
    const otherOrganization = await read('/studio/query/jobs/secret');
    expect(visitor.status).toBe(401);
    expect(otherOrganization.status).toBe(404);
    const first = await read('/studio/query/jobs?q=%22Robotics%22&limit=1');
    expect(first.status).toBe(200);
    expect(first.headers.get('cache-control')).toBe('private, no-store');
    const page = Schema.decodeUnknownSync(Query.jobsPage)(await first.json());
    expect(page.jobs.map((job) => job.id)).toEqual(['one']);
    expect(page.jobs[0]).not.toHaveProperty('posting');
    expect(page.total).toBe(2);
    expect(page.stageCounts).toMatchObject({ Offer: 1, Applied: 1 });
    const second = await read(
      `/studio/query/jobs?q=Robotics&limit=1&cursor=${encodeURIComponent(page.nextCursor ?? '')}`,
    );
    expect(
      Schema.decodeUnknownSync(Query.jobsPage)(await second.json()).jobs.map((job) => job.id),
    ).toEqual(['two']);

    const detail = await read('/studio/query/jobs/one?ignored=1');
    const job = Schema.decodeUnknownSync(Query.jobDetail)(await detail.json());
    expect(job.job.posting).toBe('Robotics control');
    expect(job.companyContacts.map((contact) => contact.id)).toEqual(['contact']);
    const apps = await read('/studio/query/applications?status=offer');
    const applications = Schema.decodeUnknownSync(Query.applicationsPage)(await apps.json());
    expect(applications.counts).toMatchObject({ active: 2, applied: 1, offer: 1 });
    expect(applications.applications[0]?.contacts.map((contact) => contact.id)).toEqual([
      'contact',
    ]);

    const companies = await read('/studio/query/companies?q=Fernwick');
    const found = Schema.decodeUnknownSync(Query.companiesPage)(await companies.json());
    expect(found.companies[0]).toMatchObject({ name: 'Fernwick', jobCount: 2 });
    const company = await read(`/studio/query/companies/${found.companies[0]?.id}?limit=1`);
    const companyDetail = Schema.decodeUnknownSync(Query.companyDetail)(await company.json());
    expect(companyDetail.total).toBe(2);
    expect(companyDetail.jobs).toHaveLength(1);
    expect(companyDetail.contacts).toHaveLength(1);

    const resume = await read('/studio/query/resume/general');
    expect(Schema.decodeUnknownSync(Query.generalResume)(await resume.json())).toMatchObject({
      resume: null,
      bank: { roles: 0, facts: 0 },
    });

    const boardFirstRes = await read('/studio/boards/search?mode=openings&pageSize=2');
    expect(boardFirstRes.status).toBe(200);
    const boardFirst: unknown = await boardFirstRes.json();
    expect(Fields.matches(BoardSearch.boardOpeningSearchFields, boardFirst)).toBe(true);
    if (Fields.matches(BoardSearch.boardOpeningSearchFields, boardFirst)) {
      expect(boardFirst.openings.map((o) => o.id)).toEqual(['op-1', 'op-2']);
      expect(boardFirst.nextCursor).toBe('1');
      const boardSecondRes = await read(
        `/studio/boards/search?mode=openings&pageSize=2&cursor=${encodeURIComponent(boardFirst.nextCursor ?? '')}`,
      );
      expect(boardSecondRes.status).toBe(200);
      const boardSecond: unknown = await boardSecondRes.json();
      expect(Fields.matches(BoardSearch.boardOpeningSearchFields, boardSecond)).toBe(true);
      if (Fields.matches(BoardSearch.boardOpeningSearchFields, boardSecond)) {
        expect(boardSecond.page).toBe(1);
        expect(boardSecond.openings.map((o) => o.id)).toEqual(['op-3']);
        expect(boardSecond.nextCursor).toBeNull();
      }
    }
  } finally {
    await web.dispose();
  }
});

test('jobs commit a small org pulse, and fit status emits only when the connection changes', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const log = yield* EventLogModule.EventLog;
      const actor = { userId: 'owner', organizationId: 'org-a' };
      yield* log.commit('org-a', 'add', (db) =>
        addJobServer.run(
          {
            id: 'job',
            read: false,
            url: '',
            title: 'Engineer',
            at: '2026-12-21T00:00:00Z',
          },
          { db, actor },
        ),
      );
      const first = yield* JobAlerts.writeFitStatus('org-a', true, 'check-one');
      const same = yield* JobAlerts.writeFitStatus('org-a', true, 'check-two');
      const changed = yield* JobAlerts.writeFitStatus('org-a', false, 'check-three');
      const org = yield* Stream.runCollect(log.backlog('org-a', 0, new Set(['org:org-a'])));
      const privateJobs = yield* Stream.runCollect(
        log.backlog('org-a', 0, new Set(['jobs-server:org-a'])),
      );
      return { first, same, changed, org, privateJobs };
    }).pipe(Effect.provide(JobsModule.JobsTest())),
  );

  expect(result.same).toBe(result.first);
  expect(result.changed).toBe(result.same + 1);
  const changes = result.org.flatMap((page) => page.deltas).flatMap((delta) => delta.changes);
  expect(changes.map((change) => change.model)).toEqual(['StudioPulse', 'FitStatus', 'FitStatus']);
  expect(changes[0]?.data).toMatchObject({
    id: 'pulse',
    jobsRev: 1,
    companiesRev: 1,
    boardsRev: 0,
    resumesRev: 0,
  });
  expect(
    result.privateJobs
      .flatMap((page) => page.deltas)
      .flatMap((delta) => delta.changes)
      .map((change) => change.model),
  ).toEqual(['Job']);
});

test('jobs query route filters by posted window and ignores unknown posted values', async () => {
  const dayMs = 86_400_000;
  const now = Date.parse('2026-12-22T12:00:00.000Z');
  const manualClock = Clocks.makeManualClock(now);
  const postedSeed = Layer.effectDiscard(
    Effect.gen(function* () {
      const db = yield* DatabaseModule.Database;
      yield* db.unsafe(
        `INSERT INTO jobs_jobs
         (organization_id, id, company, title, posting, source, stage, posted_at, found_at, updated_at)
         VALUES ('org-a', 'fresh', 'Fernwick', 'Staff Engineer', 'Systems', 'pull', 'Found', ?, ?, ?),
                ('org-a', 'stale', 'Fernwick', 'Staff Engineer', 'Systems', 'pull', 'Found', ?, ?, ?)`,
        [
          now - 3_600_000,
          now - 3_600_000,
          now - 3_600_000,
          now - 5 * dayMs,
          now - 5 * dayMs,
          now - 5 * dayMs,
        ],
      );
    }),
  );
  const app = HttpRoutes<RouteServicesOf<typeof Server.jobsServer.routes>>(
    Server.jobsServer.routes,
    [Jobs.jobsContract],
  ).pipe(
    Layer.provide(actors),
    Layer.provide(postedSeed.pipe(Layer.provideMerge(JobsModule.JobsTest()))),
    Layer.provide(Layer.succeed(Clock.Clock)(manualClock.clock)),
  );
  const web = HttpRouter.toWebHandler(app, { disableLogger: true });
  try {
    const recentRes = await web.handler(
      new Request('http://studio.test/studio/query/jobs?posted=24h', {
        headers: { 'x-test-owner': 'allowed' },
      }),
    );
    expect(recentRes.status).toBe(200);
    const recent = Schema.decodeUnknownSync(Query.jobsPage)(await recentRes.json());
    expect(recent.jobs.map((job) => job.id)).toEqual(['fresh']);

    const weekRes = await web.handler(
      new Request('http://studio.test/studio/query/jobs?posted=7d', {
        headers: { 'x-test-owner': 'allowed' },
      }),
    );
    expect(weekRes.status).toBe(200);
    const week = Schema.decodeUnknownSync(Query.jobsPage)(await weekRes.json());
    expect(week.jobs.map((job) => job.id)).toEqual(['fresh', 'stale']);

    const invalidRes = await web.handler(
      new Request('http://studio.test/studio/query/jobs?posted=99d', {
        headers: { 'x-test-owner': 'allowed' },
      }),
    );
    expect(invalidRes.status).toBe(200);
    const invalid = Schema.decodeUnknownSync(Query.jobsPage)(await invalidRes.json());
    expect(invalid.jobs.map((job) => job.id)).toEqual(['fresh', 'stale']);
  } finally {
    await web.dispose();
  }
});
