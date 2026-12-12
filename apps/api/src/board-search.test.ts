import { expect, test } from 'bun:test';

import { readPublicBank } from '@repo/bank/contract/bank';
import { Actors } from '@repo/identity/service/actors';
import { ActorsTest, testActor } from '@repo/identity/testing/actor';
import { boardIndexId, boardIndexRecord, indexDirectory } from '@repo/jobs/contract/board-index';
import { readBoardOpenings } from '@repo/jobs/contract/board-openings';
import {
  boardCompanySearchFields,
  boardOpeningSearchFields,
  searchBoardOpenings,
} from '@repo/jobs/contract/board-search';
import { jobRecord } from '@repo/jobs/contract/jobs';
import { jobsClient } from '@repo/jobs/runtime/client';
import { directoryBoardsOf } from '@repo/jobs/service/directory-boards';
import { JobBoardsTest, fakeBoards, noSources } from '@repo/jobs/testing/jobs';
import { matches } from '@repo/sync/contract/fields';
import { createPool } from '@repo/sync/runtime/pool';
import { engine } from '@repo/sync/runtime/transport';
import { SyncRpcs } from '@repo/sync/types/protocol';
import { Effect, Layer, Schedule } from 'effect';
import { RpcClient } from 'effect/rpc';

import { socketClient, syncUrl, testServerWith } from '@/test/socket';

const directory = directoryBoardsOf(
  [
    'Fernwick\tfernwick.example\tboard\tgreenhouse\tfernwick\thttps://job-boards.greenhouse.io/fernwick',
    'Northwind\tnorthwind.example\tboard\tashby\tnorthwind\thttps://jobs.ashbyhq.com/northwind',
  ].join('\n'),
  'fernwick.example\tgrowth\t300\tAustin, TX\tDeveloper Infrastructure',
);

const secretOpeningTitle = 'SecretInternalBoardOpening Platform Engineer';

function seedBoards(boards: ReturnType<typeof fakeBoards>) {
  boards.answer('https://job-boards.greenhouse.io/fernwick', {
    jobs: [
      {
        id: 301,
        title: secretOpeningTitle,
        location: { name: 'Remote, US' },
        absolute_url: 'https://job-boards.greenhouse.io/fernwick/jobs/301',
        departments: [{ name: 'Engineering' }],
        first_published: '2026-12-10T10:00:00Z',
        pay_input_ranges: [{ min_cents: 19_000_000, max_cents: 23_000_000, currency_type: 'USD' }],
        content: 'Build distributed search.',
      },
      {
        id: 302,
        title: 'Enterprise Sales Lead',
        location: { name: 'New York, NY' },
        absolute_url: 'https://job-boards.greenhouse.io/fernwick/jobs/302',
        departments: [{ name: 'Sales' }],
        first_published: '2026-12-11T10:00:00Z',
        content: 'Grow enterprise.',
      },
    ],
  });
  boards.answer('https://jobs.ashbyhq.com/northwind', {
    jobs: [
      {
        id: 'nw-1',
        title: 'Senior Security Engineer',
        department: 'Security',
        location: 'Remote',
        workplaceType: 'Remote',
        publishedAt: '2026-12-11T12:00:00Z',
        jobUrl: 'https://jobs.ashbyhq.com/northwind/nw-1',
      },
    ],
  });
}

test('GET /studio/boards/search enforces owner auth, tenant isolation, and public route isolation', async () => {
  const boards = fakeBoards();
  seedBoards(boards);
  const actors = Layer.succeed(Actors)({
    fromHeaders: (headers) => {
      if (headers['x-test-org'] === 'org-a') {
        return Effect.succeed({ ...testActor, organizationId: 'org-a' });
      }
      if (headers['x-test-org'] === 'org-b') {
        return Effect.succeed({ ...testActor, organizationId: 'org-b' });
      }
      return Effect.die(new Error('Owner required'));
    },
  });

  await Effect.runPromise(
    Effect.gen(function* () {
      const origin = (yield* syncUrl).replace('ws:', 'http:');
      yield* Effect.promise(async () => {
        const unauthed = await fetch(new URL(searchBoardOpenings.path, origin));
        expect(unauthed.ok).toBe(false);

        const readUrl = new URL(readBoardOpenings.path, origin);
        readUrl.searchParams.set('url', 'https://job-boards.greenhouse.io/fernwick');
        const readRes = await fetch(readUrl, { headers: { 'x-test-org': 'org-a' } });
        expect(readRes.status).toBe(200);

        const openingsUrl = new URL(searchBoardOpenings.path, origin);
        openingsUrl.searchParams.set('mode', 'openings');
        openingsUrl.searchParams.set('q', 'SecretInternalBoardOpening');
        openingsUrl.searchParams.set('softwareOnly', 'true');
        const orgASearch = await fetch(openingsUrl, { headers: { 'x-test-org': 'org-a' } });
        expect(orgASearch.status).toBe(200);
        expect(orgASearch.headers.get('cache-control')).toContain('private');
        expect(orgASearch.headers.get('cache-control')).toContain('no-store');
        const orgABody: unknown = await orgASearch.json();
        expect(matches(boardOpeningSearchFields, orgABody)).toBe(true);
        if (matches(boardOpeningSearchFields, orgABody)) {
          expect(orgABody.openings.map((o) => o.id)).toEqual(['301']);
        }

        const companiesUrl = new URL(searchBoardOpenings.path, origin);
        companiesUrl.searchParams.set('mode', 'companies');
        companiesUrl.searchParams.set('softwareOnly', 'true');
        companiesUrl.searchParams.set('workplace', 'Remote');
        const orgACompanies = await fetch(companiesUrl, { headers: { 'x-test-org': 'org-a' } });
        const orgACompanyBody: unknown = await orgACompanies.json();
        expect(matches(boardCompanySearchFields, orgACompanyBody)).toBe(true);
        if (matches(boardCompanySearchFields, orgACompanyBody)) {
          expect(orgACompanyBody.matches.map((m) => m.boardId)).toEqual(['greenhouse:fernwick']);
          expect(orgACompanyBody.matches[0]?.sampleOpenings.map((s) => s.id)).toEqual(['301']);
        }

        // Org B must see zero results from Org A's indexed boards.
        const orgBSearch = await fetch(openingsUrl, { headers: { 'x-test-org': 'org-b' } });
        const orgBBody: unknown = await orgBSearch.json();
        expect(matches(boardOpeningSearchFields, orgBBody)).toBe(true);
        if (matches(boardOpeningSearchFields, orgBBody)) {
          expect(orgBBody.total).toBe(0);
          expect(orgBBody.openings).toEqual([]);
        }

        // Public endpoints never leak indexed openings.
        const publicRes = await fetch(new URL(readPublicBank.path, origin));
        expect(await publicRes.text()).not.toContain(secretOpeningTitle);
      });
    }).pipe(
      Effect.provide(testServerWith(actors, JobBoardsTest(boards, { ...noSources(), directory }))),
    ),
  );
}, 20_000);

test('indexDirectory command indexes directory boards over the sync socket without writing jobs_jobs', async () => {
  const boards = fakeBoards();
  seedBoards(boards);
  const pool = createPool(jobsClient.localChanges, jobsClient.contract);

  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const ws = yield* syncUrl;
      const origin = ws.replace('ws:', 'http:');
      return yield* Effect.gen(function* () {
        const client = yield* RpcClient.make(SyncRpcs);
        yield* Effect.forkScoped(engine(pool, client, 'digest', () => {}));
        pool.run(indexDirectory, { at: '2026-12-12T10:00:00.000Z' });
        yield* Effect.sync(() => {
          const row = pool.get(boardIndexRecord, boardIndexId);
          return Boolean(row && !row.running && row.indexedBoards === 2);
        }).pipe(
          Effect.repeat({ until: Boolean, schedule: Schedule.spaced('20 millis') }),
          Effect.timeout('10 seconds'),
        );
        const searchBody = yield* Effect.promise(async () => {
          const target = new URL(searchBoardOpenings.path, origin);
          target.searchParams.set('q', 'Security');
          const res = await fetch(target);
          expect(res.status).toBe(200);
          return (await res.json()) as unknown;
        });
        return {
          index: pool.get(boardIndexRecord, boardIndexId),
          jobs: pool.ids(jobRecord),
          searchBody,
        };
      }).pipe(Effect.scoped, Effect.provide(socketClient(ws)));
    }).pipe(
      Effect.provide(
        testServerWith(ActorsTest(), JobBoardsTest(boards, { ...noSources(), directory })),
      ),
    ),
  );

  expect(outcome.index).toMatchObject({
    running: false,
    indexedBoards: 2,
    totalBoards: 2,
    totalOpenings: 3,
    sweOpenings: 2,
    problem: '',
  });
  expect(outcome.jobs).toEqual([]);
  expect(matches(boardOpeningSearchFields, outcome.searchBody)).toBe(true);
  if (matches(boardOpeningSearchFields, outcome.searchBody)) {
    expect(outcome.searchBody.openings.map((o) => o.companyName)).toEqual(['Northwind']);
  }
}, 20_000);
