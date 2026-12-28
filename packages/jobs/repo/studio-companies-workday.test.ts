import { expect, test } from 'bun:test';

import * as SummariesRepo from '@repo/jobs/repo/board-summaries';
import * as JobsRepo from '@repo/jobs/repo/jobs';
import * as Server from '@repo/jobs/runtime/server.server';
import * as CompanyQuery from '@repo/jobs/service/query-companies.server';
import * as SyncDb from '@repo/sync/service/database';
import * as TestDb from '@repo/sync/testing/database';
import { Effect } from 'effect';

const org = 'workday-companies-org';
const now = new Date('2026-12-22T00:00:00.000Z');

test('a localized Workday directory board keeps its watch and summary on the stable company route', async () => {
  const companyId = 'bank-of-america';
  const localizedUrl = 'https://ghr.wd1.myworkdayjobs.com/en-us/lateral-us';
  const boardUrl = 'https://ghr.wd1.myworkdayjobs.com/lateral-us';
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* SyncDb.Database;
      yield* Server.migrateJobs(db);
      yield* JobsRepo.saveCompany(db, {
        id: 'watch-workday',
        organizationId: org,
        name: 'Bank of America',
        boardUrl,
        lastReadAt: now,
        lastPostingCount: 0,
        lastKeptCount: 0,
        lastProblem: '',
        createdAt: now,
        updatedAt: now,
      });
      yield* SummariesRepo.saveBoardSummary(db, {
        id: 'workday:ghr.wd1.lateral-us',
        organizationId: org,
        boardUrl,
        totalOpenings: 7,
        sweOpenings: 3,
        newestPostedAt: now,
        newestSweAt: now,
        workplaces: ['Hybrid'],
        paySummary: '',
        checkedAt: now,
      });
      const listing = yield* CompanyQuery.queryCompanies(db, org, {
        watched: true,
        hasOpenings: true,
      });
      const detail = yield* CompanyQuery.queryCompany(db, org, companyId, {});
      return { listing, detail };
    }).pipe(Effect.provide(TestDb.DatabaseTest())),
  );

  expect(result.listing.companies.map((company) => company.id)).toEqual([companyId]);
  expect(result.detail?.company).toMatchObject({
    id: companyId,
    board: { provider: 'Workday', url: localizedUrl },
    watched: true,
    watch: { id: 'watch-workday', boardUrl },
    summary: { totalOpenings: 7, sweOpenings: 3 },
  });
});
