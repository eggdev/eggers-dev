import { expect, test } from 'bun:test';

import * as Bank from '@repo/bank/contract/bank';
import { Actors } from '@repo/identity/service/actors';
import * as Actor from '@repo/identity/testing/actor';
import * as BoardIndex from '@repo/jobs/contract/board-index';
import * as BoardOpenings from '@repo/jobs/contract/board-openings';
import * as BoardSearch from '@repo/jobs/contract/board-search';
import * as Boards from '@repo/jobs/contract/boards';
import * as Jobs from '@repo/jobs/contract/jobs';
import { jobsClient } from '@repo/jobs/runtime/client';
import * as DirectoryBoards from '@repo/jobs/service/directory-boards';
import * as JobBoards2 from '@repo/jobs/service/job-boards';
import * as Jobs2 from '@repo/jobs/testing/jobs';
import { BoardUnread } from '@repo/jobs/types/board-unread';
import * as Fields from '@repo/sync/contract/fields';
import * as Pool from '@repo/sync/runtime/pool';
import * as Transport from '@repo/sync/runtime/transport';
import * as Protocol from '@repo/sync/types/protocol';
import { Effect, Layer, Schedule } from 'effect';
import { RpcClient } from 'effect/rpc';

import * as Socket from '@/test/socket';

const directory = DirectoryBoards.directoryBoardsOf(
  [
    'Fernwick\tfernwick.example\tboard\tgreenhouse\tfernwick\thttps://job-boards.greenhouse.io/fernwick',
    'Northwind\tnorthwind.example\tboard\tashby\tnorthwind\thttps://jobs.ashbyhq.com/northwind',
  ].join('\n'),
  'fernwick.example\tgrowth\t300\tAustin, TX\tDeveloper Infrastructure',
);

const secretOpeningTitle = 'SecretInternalBoardOpening Platform Engineer';

function seedBoards(boards: ReturnType<typeof Jobs2.fakeBoards>) {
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
  const boards = Jobs2.fakeBoards();
  seedBoards(boards);
  const actors = Layer.succeed(Actors)({
    fromHeaders: (headers) => {
      if (headers['x-test-org'] === 'org-a') {
        return Effect.succeed({ ...Actor.testActor, organizationId: 'org-a' });
      }
      if (headers['x-test-org'] === 'org-b') {
        return Effect.succeed({ ...Actor.testActor, organizationId: 'org-b' });
      }
      return Effect.die(new Error('Owner required'));
    },
  });

  await Effect.runPromise(
    Effect.gen(function* () {
      const origin = (yield* Socket.syncUrl).replace('ws:', 'http:');
      yield* Effect.promise(async () => {
        const unauthed = await fetch(new URL(BoardSearch.searchBoardOpenings.path, origin));
        expect(unauthed.ok).toBe(false);

        const readUrl = new URL(BoardOpenings.readBoardOpenings.path, origin);
        readUrl.searchParams.set('url', 'https://job-boards.greenhouse.io/fernwick');
        const readRes = await fetch(readUrl, { headers: { 'x-test-org': 'org-a' } });
        expect(readRes.status).toBe(200);

        const openingsUrl = new URL(BoardSearch.searchBoardOpenings.path, origin);
        openingsUrl.searchParams.set('mode', 'openings');
        openingsUrl.searchParams.set('q', 'SecretInternalBoardOpening');
        openingsUrl.searchParams.set('softwareOnly', 'true');
        const orgASearch = await fetch(openingsUrl, { headers: { 'x-test-org': 'org-a' } });
        expect(orgASearch.status).toBe(200);
        expect(orgASearch.headers.get('cache-control')).toContain('private');
        expect(orgASearch.headers.get('cache-control')).toContain('no-store');
        const orgABody: unknown = await orgASearch.json();
        expect(Fields.matches(BoardSearch.boardOpeningSearchFields, orgABody)).toBe(true);
        if (Fields.matches(BoardSearch.boardOpeningSearchFields, orgABody)) {
          expect(orgABody.openings.map((o) => o.id)).toEqual(['301']);
        }

        const companiesUrl = new URL(BoardSearch.searchBoardOpenings.path, origin);
        companiesUrl.searchParams.set('mode', 'companies');
        companiesUrl.searchParams.set('softwareOnly', 'true');
        companiesUrl.searchParams.set('workplace', 'Remote');
        const orgACompanies = await fetch(companiesUrl, { headers: { 'x-test-org': 'org-a' } });
        const orgACompanyBody: unknown = await orgACompanies.json();
        expect(Fields.matches(BoardSearch.boardCompanySearchFields, orgACompanyBody)).toBe(true);
        if (Fields.matches(BoardSearch.boardCompanySearchFields, orgACompanyBody)) {
          expect(orgACompanyBody.matches.map((m) => m.boardId)).toEqual(['greenhouse:fernwick']);
          expect(orgACompanyBody.matches[0]?.sampleOpenings.map((s) => s.id)).toEqual(['301']);
        }

        // Org B must see zero results from Org A's indexed boards.
        const orgBSearch = await fetch(openingsUrl, { headers: { 'x-test-org': 'org-b' } });
        const orgBBody: unknown = await orgBSearch.json();
        expect(Fields.matches(BoardSearch.boardOpeningSearchFields, orgBBody)).toBe(true);
        if (Fields.matches(BoardSearch.boardOpeningSearchFields, orgBBody)) {
          expect(orgBBody.total).toBe(0);
          expect(orgBBody.openings).toEqual([]);
        }

        // Public endpoints never leak indexed openings.
        const publicRes = await fetch(new URL(Bank.readPublicBank.path, origin));
        expect(await publicRes.text()).not.toContain(secretOpeningTitle);
      });
    }).pipe(
      Effect.provide(
        Socket.testServerWith(
          actors,
          Jobs2.JobBoardsTest(boards, { ...Jobs2.noSources(), directory }),
        ),
      ),
    ),
  );
}, 20_000);

test('indexDirectory command indexes directory boards over the sync socket without writing jobs_jobs', async () => {
  const boards = Jobs2.fakeBoards();
  seedBoards(boards);
  const pool = Pool.createPool(jobsClient.localChanges, jobsClient.contract);

  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      const ws = yield* Socket.syncUrl;
      const origin = ws.replace('ws:', 'http:');
      return yield* Effect.gen(function* () {
        const client = yield* RpcClient.make(Protocol.SyncRpcs);
        yield* Effect.forkScoped(Transport.engine(pool, client, 'digest', () => {}));
        pool.run(BoardIndex.indexDirectory, { at: '2026-12-12T10:00:00.000Z' });
        yield* Effect.sync(() => {
          const row = pool.get(BoardIndex.boardIndexRecord, BoardIndex.boardIndexId);
          return Boolean(row && !row.running && row.indexedBoards === 2);
        }).pipe(
          Effect.repeat({ until: Boolean, schedule: Schedule.spaced('20 millis') }),
          Effect.timeout('10 seconds'),
        );
        const searchBody = yield* Effect.promise(async () => {
          const target = new URL(BoardSearch.searchBoardOpenings.path, origin);
          target.searchParams.set('q', 'Security');
          const res = await fetch(target);
          expect(res.status).toBe(200);
          const parsed: unknown = await res.json();
          return parsed;
        });
        return {
          index: pool.get(BoardIndex.boardIndexRecord, BoardIndex.boardIndexId),
          jobs: pool.ids(Jobs.jobRecord),
          searchBody,
        };
      }).pipe(Effect.scoped, Effect.provide(Socket.socketClient(ws)));
    }).pipe(
      Effect.provide(
        Socket.testServerWith(
          Actor.ActorsTest(),
          Jobs2.JobBoardsTest(boards, { ...Jobs2.noSources(), directory }),
        ),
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
  expect(Fields.matches(BoardSearch.boardOpeningSearchFields, outcome.searchBody)).toBe(true);
  if (Fields.matches(BoardSearch.boardOpeningSearchFields, outcome.searchBody)) {
    expect(outcome.searchBody.openings.map((o) => o.companyName)).toEqual(['Northwind']);
  }
}, 20_000);

function deferredSignal() {
  let resolve!: () => void;
  const promise = new Promise<void>((_resolve) => {
    resolve = _resolve;
  });
  return { promise, resolve };
}

test('overlapping board refreshes keep newer read-start response when older read resolves last', async () => {
  const startedFirst = deferredSignal();
  const releaseFirst = deferredSignal();
  let calls = 0;

  const racingBoards = Layer.succeed(JobBoards2.JobBoards)({
    readBoard: (board) => {
      calls += 1;
      const callIndex = calls;
      if (callIndex === 1) {
        startedFirst.resolve();
        return Effect.promise(() => releaseFirst.promise).pipe(
          Effect.as([
            {
              postingId: 'older-1',
              title: 'Older Engineer',
              place: 'Remote',
              department: 'Engineering',
              workplace: 'Remote',
              remote: true,
              postedAt: '2026-12-10T09:00:00Z',
              closesAt: '',
              pay: '',
              posting: '',
              employment: '',
              url: `${Boards.boardUrlOf(board)}/jobs/older-1`,
            },
          ]),
        );
      }
      return Effect.succeed([
        {
          postingId: 'newer-1',
          title: 'Newer Engineer',
          place: 'Remote',
          department: 'Engineering',
          workplace: 'Remote',
          remote: true,
          postedAt: '2026-12-11T09:00:00Z',
          closesAt: '',
          pay: '',
          posting: '',
          employment: '',
          url: `${Boards.boardUrlOf(board)}/jobs/newer-1`,
        },
      ]);
    },
    readPosting: () => Effect.fail(new BoardUnread({ problem: 'gone', detail: 'unused' })),
  });

  const racingSources = Layer.merge(
    Jobs2.JobBoardsTest(Jobs2.fakeBoards(), { ...Jobs2.noSources(), directory }),
    racingBoards,
  );

  await Effect.runPromise(
    Effect.gen(function* () {
      const origin = (yield* Socket.syncUrl).replace('ws:', 'http:');
      yield* Effect.promise(async () => {
        const readUrl = new URL(BoardOpenings.readBoardOpenings.path, origin);
        readUrl.searchParams.set('url', 'https://job-boards.greenhouse.io/fernwick');
        const req1 = fetch(readUrl);
        await startedFirst.promise;
        const res2 = await fetch(readUrl);
        expect(res2.status).toBe(200);
        const body2: unknown = await res2.json();
        const checkedAt2 =
          typeof body2 === 'object' && body2 !== null && 'checkedAt' in body2
            ? String(body2.checkedAt)
            : '';

        const searchUrl = new URL(BoardSearch.searchBoardOpenings.path, origin);
        searchUrl.searchParams.set('q', 'Engineer');
        const midRes = await fetch(searchUrl);
        const midSearch: unknown = await midRes.json();
        expect(Fields.matches(BoardSearch.boardOpeningSearchFields, midSearch)).toBe(true);
        if (Fields.matches(BoardSearch.boardOpeningSearchFields, midSearch)) {
          expect(midSearch.openings.map((o) => o.title)).toEqual(['Newer Engineer']);
        }

        releaseFirst.resolve();
        const res1 = await req1;
        expect(res1.status).toBe(200);

        const afterRes = await fetch(searchUrl);
        const afterSearch: unknown = await afterRes.json();
        expect(Fields.matches(BoardSearch.boardOpeningSearchFields, afterSearch)).toBe(true);
        if (Fields.matches(BoardSearch.boardOpeningSearchFields, afterSearch)) {
          expect(afterSearch.openings.map((o) => o.title)).toEqual(['Newer Engineer']);
          expect(afterSearch.openings[0]?.checkedAt).toBe(checkedAt2);
        }
      });
    }).pipe(Effect.provide(Socket.testServerWith(Actor.ActorsTest(), racingSources))),
  );
}, 20_000);
