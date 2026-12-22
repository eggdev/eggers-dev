import { expect, test } from 'bun:test';

import * as BoardSummaries from '@repo/jobs/contract/board-summaries';
import * as Boards from '@repo/jobs/contract/boards';
import * as Companies from '@repo/jobs/contract/studio-companies';
import * as SummariesRepo from '@repo/jobs/repo/board-summaries';
import * as ContactsRepo from '@repo/jobs/repo/contacts';
import * as FitsRepo from '@repo/jobs/repo/fits';
import * as JobsRepo from '@repo/jobs/repo/jobs';
import * as Server from '@repo/jobs/runtime/server.server';
import * as Directory from '@repo/jobs/service/company-directory';
import * as CompanyQuery from '@repo/jobs/service/query-companies.server';
import * as SyncDb from '@repo/sync/service/database';
import * as TestDb from '@repo/sync/testing/database';
import { Effect } from 'effect';

const org = 'companies-parity-org';
const now = new Date('2026-12-22T00:00:00.000Z');

function jobRow(
  id: string,
  overrides: {
    readonly company: string;
    readonly companyId?: string;
    readonly url: string;
    readonly postingKey: string;
    readonly foundAt?: Date;
  },
) {
  return {
    ...JobsRepo.unappliedJob,
    id,
    organizationId: org,
    company: overrides.company,
    companyId: overrides.companyId ?? '',
    title: `Engineer ${id}`,
    place: 'Remote',
    posting: 'Build systems.',
    url: overrides.url,
    source: 'pull' as const,
    postingKey: overrides.postingKey,
    stage: 'Found' as const,
    listed: true,
    readState: 'done' as const,
    readProblem: '' as const,
    foundAt: overrides.foundAt ?? now,
    updatedAt: overrides.foundAt ?? now,
    promptAlerts: [],
  };
}

test('queryCompanies preserves Lever region, distinct URLs, Unicode names, summaries, and DO param limits', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* SyncDb.Database;
      yield* Server.migrateJobs(db);

      const watchUmlaut = yield* JobsRepo.saveCompany(db, {
        id: 'watch-umlaut',
        organizationId: org,
        name: 'ÄExample',
        boardUrl: 'https://jobs.ashbyhq.com/aexample',
        lastReadAt: now,
        lastPostingCount: 0,
        lastKeptCount: 0,
        lastProblem: '',
        createdAt: now,
        updatedAt: now,
      });

      const jobs = [
        jobRow('lever-us', {
          company: 'AcmeRegion',
          url: 'https://jobs.lever.co/acme-region/1',
          postingKey: 'lever:acme-region:1',
        }),
        jobRow('lever-eu', {
          company: 'AcmeRegion',
          url: 'https://jobs.eu.lever.co/acme-region/2',
          postingKey: 'lever:acme-region:2',
        }),
        jobRow('dup-url-1', {
          company: 'DualBoard',
          url: 'https://jobs.lever.co/dual-one/1',
          postingKey: '',
        }),
        jobRow('dup-url-2', {
          company: 'DualBoard',
          url: 'https://boards.greenhouse.io/dual-two/jobs/2',
          postingKey: '',
        }),
        jobRow('umlaut-upper', {
          company: 'ÄExample',
          companyId: watchUmlaut.id,
          url: 'https://aexample.example/jobs/1',
          postingKey: '',
        }),
        jobRow('umlaut-lower', {
          company: 'äexample',
          url: 'https://aexample.example/jobs/2',
          postingKey: '',
        }),
        ...globalThis.Array.from({ length: 40 }, (_, i) =>
          jobRow(`many-${i}`, {
            company: `ManyVariant ${i}`,
            url: `https://jobs.lever.co/many-board/${i}`,
            postingKey: `lever:many-board:${i}`,
          }),
        ),
        jobRow('summary-co', {
          company: 'IndexedCo',
          url: 'https://jobs.ashbyhq.com/indexed-co/1',
          postingKey: 'ashby:indexed-co:1',
        }),
      ];

      for (const row of jobs) {
        yield* JobsRepo.saveJob(db, row);
      }

      const indexedBoard = Boards.boardOf('https://jobs.ashbyhq.com/indexed-co');
      if (!indexedBoard) {
        throw new Error('expected indexed board');
      }
      const summaryRow = yield* SummariesRepo.saveBoardSummary(db, {
        id: BoardSummaries.boardSummaryKeyOf(indexedBoard),
        organizationId: org,
        boardUrl: Boards.boardUrlOf(indexedBoard),
        totalOpenings: 7,
        sweOpenings: 3,
        newestPostedAt: now,
        newestSweAt: now,
        workplaces: ['Remote'],
        paySummary: '',
        checkedAt: now,
      });

      const allCompanies = [];
      let cursor: string | undefined;
      for (;;) {
        const page = yield* CompanyQuery.queryCompanies(db, org, {
          limit: 100,
          ...(cursor ? { cursor } : {}),
        });
        allCompanies.push(...page.companies);
        if (!page.nextCursor) {
          break;
        }
        cursor = page.nextCursor;
      }
      const list = { companies: allCompanies };
      const openingsOnly = yield* CompanyQuery.queryCompanies(db, org, {
        hasOpenings: true,
        limit: 100,
      });
      const usDetail = yield* CompanyQuery.queryCompany(db, org, 'board.lever.acme~2d~region', {
        limit: 10,
      });
      const euDetail = yield* CompanyQuery.queryCompany(db, org, 'board.lever.eu.acme~2d~region', {
        limit: 10,
      });
      const manyPage1 = yield* CompanyQuery.queryCompany(db, org, 'board.lever.many~2d~board', {
        limit: 15,
      });
      const manyPage2 = manyPage1?.nextCursor
        ? yield* CompanyQuery.queryCompany(db, org, 'board.lever.many~2d~board', {
            limit: 15,
            cursor: manyPage1.nextCursor,
          })
        : null;

      const reference = Companies.studioCompanies(
        Directory.getCompanyDirectory(),
        [JobsRepo.companyToRecord(watchUmlaut)],
        jobs.map(JobsRepo.jobToRecord),
        Directory.getCompanyMetadata(),
        summaryRow ? [SummariesRepo.boardSummaryToRecord(summaryRow)] : [],
        [],
      );
      const byId = new Map(list.companies.map((company) => [company.id, company]));
      const umlautEntry = reference.find((company) => company.id === 'board.ashby.aexample');
      return {
        usDetail,
        euDetail,
        dualOne: byId.get('board.lever.dual~2d~one'),
        dualTwo: byId.get('board.greenhouse.dual~2d~two'),
        umlautCount: byId.get('board.ashby.aexample')?.jobCount,
        refUmlautCount: umlautEntry?.jobs.length,
        manyPage1Count: manyPage1?.jobs.length,
        manyPage2Count: manyPage2?.jobs.length,
        manyTotal: manyPage1?.total,
        openingsIds: openingsOnly.companies.map((c) => c.id),
        indexedOpenings: byId.get('board.ashby.indexed~2d~co')?.summary?.totalOpenings,
        parityIds: list.companies.map((c) => [c.id, c.jobCount]),
        refIds: reference.map((c) => [c.id, c.jobs.length]),
      };
    }).pipe(Effect.provide(TestDb.DatabaseTest())),
  );

  expect(result.usDetail?.jobs.map((j) => j.id)).toEqual(['lever-us']);
  expect(result.euDetail?.jobs.map((j) => j.id)).toEqual(['lever-eu']);
  expect(result.dualOne?.jobCount).toBe(1);
  expect(result.dualTwo?.jobCount).toBe(1);
  expect(result.umlautCount).toBe(2);
  expect(result.refUmlautCount).toBe(2);
  expect(result.manyTotal).toBe(40);
  expect(result.manyPage1Count).toBe(15);
  expect(result.manyPage2Count).toBe(15);
  expect(result.openingsIds).toContain('board.ashby.indexed~2d~co');
  expect(result.indexedOpenings).toBe(7);
  expect(result.parityIds).toEqual(result.refIds);
});

test('companyJobAggregates preserves readJobs ordering so mixed board/name groups match studioCompanies', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* SyncDb.Database;
      yield* Server.migrateJobs(db);
      const rows = [
        jobRow('qzx-board', {
          company: 'Qzx Acme',
          url: 'https://jobs.lever.co/qzx-newco/one',
          postingKey: 'lever:qzx-newco:one',
          foundAt: new Date(100),
        }),
        jobRow('qzx-old', {
          company: 'Qzx Acme',
          url: 'https://qzx.example/careers/old',
          postingKey: '',
          foundAt: new Date(90),
        }),
        jobRow('alpha-1', {
          company: 'Alpha Labs',
          url: 'https://jobs.ashbyhq.com/alpha-labs/1',
          postingKey: 'ashby:alpha-labs:1',
          foundAt: new Date(200),
        }),
        jobRow('alpha-2', {
          company: 'Alpha',
          url: 'https://jobs.ashbyhq.com/alpha-labs/2',
          postingKey: 'ashby:alpha-labs:2',
          foundAt: new Date(100),
        }),
        jobRow('alpha-boardless', {
          company: 'Alpha Labs',
          url: 'https://alphalabs.example/careers/3',
          postingKey: '',
          foundAt: new Date(50),
        }),
      ];
      for (const row of rows) {
        yield* JobsRepo.saveJob(db, row);
      }
      const qzxDetail = yield* CompanyQuery.queryCompany(db, org, 'board.lever.qzx~2d~newco', {
        limit: 10,
      });
      const alphaDetail = yield* CompanyQuery.queryCompany(db, org, 'board.ashby.alpha~2d~labs', {
        limit: 10,
      });
      const all = yield* CompanyQuery.queryCompanies(db, org, { limit: 100 });
      const { jobs: orderedJobs } = yield* JobsRepo.readJobs(db, org);
      const ref = Companies.studioCompanies(
        Directory.getCompanyDirectory(),
        [],
        orderedJobs,
        Directory.getCompanyMetadata(),
        [],
        [],
      );
      return {
        qzxIds: qzxDetail?.jobs.map((j) => j.id).toSorted(),
        alphaIds: alphaDetail?.jobs.map((j) => j.id).toSorted(),
        actualParity: all.companies.map((c) => [c.id, c.jobCount]),
        refParity: ref.slice(0, 100).map((c) => [c.id, c.jobs.length]),
      };
    }).pipe(Effect.provide(TestDb.DatabaseTest())),
  );
  expect(result.qzxIds).toEqual(['qzx-board', 'qzx-old']);
  expect(result.alphaIds).toEqual(['alpha-1', 'alpha-2', 'alpha-boardless']);
  expect(result.actualParity).toEqual(result.refParity);
});

const ratedFit = (id: string, score: number, ratedAtMs: number) => ({
  id,
  organizationId: org,
  state: 'rated' as const,
  problem: '',
  score,
  recommendation: 'Apply',
  summary: 'Strong fit.',
  strengths: [],
  gaps: [],
  technologies: [],
  stops: [],
  grade: '' as const,
  qualifications: [],
  skills: [],
  level: '' as const,
  gapTypes: [],
  roleProblem: '',
  hiringContext: '',
  depth: 'deep' as const,
  confidence: 0,
  bankVersion: '',
  requestedAt: new Date(ratedAtMs),
  deepRequestedAt: null,
  ratedAt: new Date(ratedAtMs),
});

const interleavedQzxRows = (bUrl: string, dUrl = bUrl, dPostingKey = '') => [
  jobRow('a', {
    company: 'Qzx Acme',
    url: 'https://jobs.lever.co/qzx-newco/one',
    postingKey: '',
    foundAt: new Date(400),
  }),
  jobRow('b', { company: 'Qzx Acme', url: bUrl, postingKey: '', foundAt: new Date(300) }),
  jobRow('c', {
    company: 'Qzx Acme',
    url: 'https://jobs.ashbyhq.com/qzx-second/3',
    postingKey: '',
    foundAt: new Date(200),
  }),
  jobRow('d', {
    company: 'Qzx Acme',
    url: dUrl,
    postingKey: dPostingKey,
    foundAt: new Date(100),
  }),
];

const contactD = {
  id: 'contact-d',
  organizationId: org,
  jobId: 'd',
  name: 'Dana D',
  kind: 'recruiter' as const,
  email: 'dana@example.test',
  profileUrl: '',
  notes: '',
  lastContactedAt: null,
  createdAt: now,
  updatedAt: now,
};

function readInterleavedOwnership(db: SyncDb.SqlDatabase, dCompanyId = 'org.qzx-acme') {
  return Effect.all({
    lever: CompanyQuery.queryCompany(db, org, 'board.lever.qzx~2d~newco', { limit: 10 }),
    ashby: CompanyQuery.queryCompany(db, org, 'board.ashby.qzx~2d~second', { limit: 10 }),
    orgOnly: CompanyQuery.queryCompany(db, org, dCompanyId, { limit: 10 }),
  }).pipe(
    Effect.map(({ lever, ashby, orgOnly }) => ({
      leverJobs: lever?.jobs.map((j) => j.id).toSorted(),
      leverContacts: lever?.contacts.map((c) => c.id),
      ashbyJobs: ashby?.jobs.map((j) => j.id).toSorted(),
      orgJobs: orgOnly?.jobs.map((j) => j.id).toSorted(),
      orgContacts: orgOnly?.contacts.map((c) => c.id),
    })),
  );
}

test('interleaved boardless, substring, and unresolved suffix URLs keep chronological ownership and readJobs fit ties', async () => {
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* SyncDb.Database;
      yield* Server.migrateJobs(db);
      const rows = [
        ...interleavedQzxRows('https://x.example/2'),
        jobRow('z', {
          company: 'TieCo',
          url: 'https://jobs.lever.co/tieco/z',
          postingKey: 'lever:tieco:z',
          foundAt: new Date(400),
        }),
        jobRow('m-alpha', {
          company: 'TieCo Alt',
          url: 'https://jobs.lever.co/tieco/a',
          postingKey: 'lever:tieco:a',
          foundAt: new Date(300),
        }),
        jobRow('same-z', {
          company: 'SameTie',
          url: 'https://jobs.ashbyhq.com/sametie/z',
          postingKey: 'ashby:sametie:z',
          foundAt: new Date(400),
        }),
        jobRow('same-a', {
          company: 'SameTie',
          url: 'https://jobs.ashbyhq.com/sametie/a',
          postingKey: 'ashby:sametie:a',
          foundAt: new Date(300),
        }),
      ];
      for (const row of rows) {
        yield* JobsRepo.saveJob(db, row);
      }
      yield* ContactsRepo.saveContact(db, contactD);
      const fits = [
        yield* FitsRepo.saveFit(db, ratedFit('z', 8, 900)),
        yield* FitsRepo.saveFit(db, ratedFit('m-alpha', 8, 900)),
        yield* FitsRepo.saveFit(db, ratedFit('same-z', 8, 900)),
        yield* FitsRepo.saveFit(db, ratedFit('same-a', 8, 900)),
      ];
      const ownership = yield* readInterleavedOwnership(db);
      const tieCo = yield* CompanyQuery.queryCompany(db, org, 'board.lever.tieco', { limit: 10 });
      const sameTie = yield* CompanyQuery.queryCompany(db, org, 'board.ashby.sametie', {
        limit: 10,
      });
      const { jobs: orderedJobs } = yield* JobsRepo.readJobs(db, org);
      const ref = Companies.studioCompanies(
        Directory.getCompanyDirectory(),
        [],
        orderedJobs,
        Directory.getCompanyMetadata(),
        [],
        fits.map(FitsRepo.fitToRecord),
      );
      return {
        ...ownership,
        tieBest: tieCo?.company.bestFit?.id,
        refTieBest: ref.find((c) => c.id === 'board.lever.tieco')?.bestFit?.id,
        sameBest: sameTie?.company.bestFit?.id,
        refSameBest: ref.find((c) => c.id === 'board.ashby.sametie')?.bestFit?.id,
      };
    }).pipe(Effect.provide(TestDb.DatabaseTest())),
  );

  expect(result.leverJobs).toEqual(['a', 'b']);
  expect(result.leverContacts).toEqual([]);
  expect(result.ashbyJobs).toEqual(['c']);
  expect(result.orgJobs).toEqual(['d']);
  expect(result.orgContacts).toEqual(['contact-d']);
  expect(result.tieBest).toBe('z');
  expect(result.refTieBest).toBe('z');
  expect(result.sameBest).toBe('same-z');
  expect(result.refSameBest).toBe('same-z');

  for (const [bUrl, dUrl, dPostingKey, dCompanyId] of [
    ['https://clever.com/careers', 'https://clever.com/careers', '', 'org.qzx-acme'],
    ['https://not-jobs.lever.co/careers', 'https://not-jobs.lever.co/careers', '', 'org.qzx-acme'],
    [
      'https://clever.com/careers',
      'https://jobs.lever.co/qzx-newco/1\u0000extra',
      '',
      'org.qzx-acme',
    ],
    [
      'https://clever.com/careers',
      'https://clever.com/careers',
      'lever:qzx-newco\u0000extra:1',
      'board.lever.qzx~2d~newco~0~extra',
    ],
  ] as const) {
    const fallback = await Effect.runPromise(
      Effect.gen(function* () {
        const db = yield* SyncDb.Database;
        yield* Server.migrateJobs(db);
        for (const row of interleavedQzxRows(bUrl, dUrl, dPostingKey)) {
          yield* JobsRepo.saveJob(db, row);
        }
        yield* ContactsRepo.saveContact(db, contactD);
        const ownership = yield* readInterleavedOwnership(db, dCompanyId);
        const all = yield* CompanyQuery.queryCompanies(db, org, { limit: 100 });
        const { jobs: orderedJobs } = yield* JobsRepo.readJobs(db, org);
        const ref = Companies.studioCompanies(
          Directory.getCompanyDirectory(),
          [],
          orderedJobs,
          Directory.getCompanyMetadata(),
          [],
          [],
        );
        return {
          ...ownership,
          actualParity: all.companies.map((c) => [c.id, c.jobCount]),
          refParity: ref.slice(0, 100).map((c) => [c.id, c.jobs.length]),
        };
      }).pipe(Effect.provide(TestDb.DatabaseTest())),
    );
    expect(fallback.leverJobs).toEqual(['a', 'b']);
    expect(fallback.leverContacts).toEqual([]);
    expect(fallback.ashbyJobs).toEqual(['c']);
    expect(fallback.orgJobs).toEqual(['d']);
    expect(fallback.orgContacts).toEqual(['contact-d']);
    expect(fallback.actualParity).toEqual(fallback.refParity);
  }
});
