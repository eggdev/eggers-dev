import type { BoardSummary } from '@repo/jobs/contract/board-summaries';
import * as Companies from '@repo/jobs/contract/studio-companies';
import type { BaseCompanyTemplate, CompanyBucket } from '@repo/jobs/contract/studio-companies';
import * as Guides from '@repo/jobs/repo/apply-guides';
import * as Summaries from '@repo/jobs/repo/board-summaries';
import * as Contacts from '@repo/jobs/repo/contacts';
import * as Jobs from '@repo/jobs/repo/jobs';
import * as RowsFits from '@repo/jobs/repo/rows-fits';
import * as CompanyQuery from '@repo/jobs/repo/studio-companies-query';
import * as JobQuery from '@repo/jobs/repo/studio-jobs-query';
import * as Directory from '@repo/jobs/service/company-directory';
import type * as Query from '@repo/jobs/types/studio-query';
import type * as SyncDb from '@repo/sync/service/database';
import { Effect } from 'effect';

const enCollator = new Intl.Collator('en');

type QueryJobItem = {
  readonly id: string;
  readonly company: string;
  readonly companyId: string;
  readonly url: string;
  readonly postingKey: string;
};

type CompanyAccumulator = CompanyBucket<QueryJobItem, CompanyQuery.CompanyJobRow>;

let cachedBaseDirectory: ReadonlyArray<BaseCompanyTemplate> | undefined;

function getBaseDirectory(): ReadonlyArray<BaseCompanyTemplate> {
  if (cachedBaseDirectory) {
    return cachedBaseDirectory;
  }
  cachedBaseDirectory = Companies.buildBaseCompanyDirectory(
    Directory.getCompanyDirectory(),
    Directory.getCompanyMetadata(),
  );
  return cachedBaseDirectory;
}

function betterQueryFit(
  current: CompanyQuery.CompanyJobRow | null,
  candidate: CompanyQuery.CompanyJobRow,
): CompanyQuery.CompanyJobRow | null {
  if (candidate.fit_state !== 'rated') {
    return current;
  }
  if (!current || current.fit_state !== 'rated') {
    return candidate;
  }
  const candScore = candidate.score ?? 0;
  const curScore = current.score ?? 0;
  if (candScore !== curScore) {
    return candScore > curScore ? candidate : current;
  }
  const candDeep = candidate.depth !== 'quick';
  const curDeep = current.depth !== 'quick';
  if (candDeep !== curDeep) {
    return candDeep ? candidate : current;
  }
  return (candidate.rated_at ?? Number.NEGATIVE_INFINITY) >
    (current.rated_at ?? Number.NEGATIVE_INFINITY)
    ? candidate
    : current;
}

function toCompanySummary(entry: CompanyAccumulator): Query.CompanySummary {
  const fit = entry.bestFit ? RowsFits.fitSummaryOf(entry.bestFit) : null;
  const bestFit = fit && entry.bestFit ? { id: entry.bestFit.id, ...fit } : null;
  return {
    id: entry.id,
    name: entry.name,
    domain: entry.domain,
    careers: entry.careers,
    board: entry.board,
    watched: entry.watched,
    watch: entry.watch,
    metadata: entry.metadata,
    summary: entry.summary,
    bestFit,
    jobCount: entry.jobs.length,
    fitCount: entry.fits.length,
  };
}

function companyMapsOf(db: SyncDb.SqlDatabase, organizationId: string) {
  return Effect.all({
    watching: Jobs.companiesOf(db, organizationId),
    summaries: Summaries.readBoardSummaries(db, organizationId),
    rows: CompanyQuery.companyJobRows(db, organizationId),
  }).pipe(
    Effect.map(({ watching, summaries, rows }) => {
      const summaryById = new Map<string, BoardSummary>();
      for (const row of summaries) {
        const record = Summaries.boardSummaryToRecord(row);
        summaryById.set(record.id, record);
      }
      const index = Companies.createCompanyIndex<QueryJobItem, CompanyQuery.CompanyJobRow>(
        getBaseDirectory(),
        summaryById,
        betterQueryFit,
      );
      for (const row of watching) {
        index.addWatch(Jobs.companyToRecord(row));
      }
      for (const row of rows) {
        index.recordJob(
          {
            id: row.id,
            company: row.company,
            companyId: row.company_id,
            url: row.url,
            postingKey: row.posting_key,
          },
          row.fit_state === null ? undefined : row,
        );
      }
      return index;
    }),
  );
}

const sizeRank: globalThis.Record<string, number> = {
  unknown: 0,
  startup: 1,
  growth: 2,
  midsize: 3,
  enterprise: 4,
};

const rankers = {
  name: () => 0,
  openings: (company: CompanyAccumulator) => company.summary?.totalOpenings ?? 0,
  jobs: (company: CompanyAccumulator) => company.jobs.length,
  fit: (company: CompanyAccumulator) =>
    company.bestFit?.fit_state === 'rated' ? (company.bestFit.score ?? 0) : -1,
  recent: (company: CompanyAccumulator) => Date.parse(company.summary?.checkedAt ?? '') || 0,
  size: (company: CompanyAccumulator) => sizeRank[company.metadata?.sizeBand ?? 'unknown'] ?? 0,
};

export function queryCompanies(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  query: Query.CompaniesQuery,
) {
  return companyMapsOf(db, organizationId).pipe(
    Effect.map((maps) => {
      const words = (query.q?.trim().toLowerCase().slice(0, 500) ?? '')
        .split(/\s+/u)
        .filter(Boolean);
      const sector = query.sector?.trim().toLowerCase();
      const sort = query.sort ?? 'name';
      const rank = rankers[sort];
      const ascending = query.dir ? query.dir === 'asc' : sort === 'name';
      const filtered = [...maps.byId.values()]
        .filter((entry) => {
          const { metadata, summary } = entry;
          return (
            (query.watched === undefined || entry.watched === query.watched) &&
            (query.hasOpenings === undefined ||
              (summary?.totalOpenings ?? 0) > 0 === query.hasOpenings) &&
            (!sector || metadata?.sector.toLowerCase() === sector) &&
            (!query.size || (metadata?.sizeBand ?? 'unknown') === query.size) &&
            words.every((word) => entry.searchable.includes(word))
          );
        })
        .toSorted((a, b) => {
          const primary = ascending ? rank(a) - rank(b) : rank(b) - rank(a);
          const byName =
            sort === 'name' && !ascending
              ? enCollator.compare(b.name, a.name)
              : enCollator.compare(a.name, b.name);
          let byId = 0;
          if (a.id < b.id) {
            byId = -1;
          } else if (a.id > b.id) {
            byId = 1;
          }
          return primary || byName || byId;
        });
      const index = query.cursor
        ? filtered.findIndex((company) => company.id === query.cursor) + 1
        : 0;
      const limit = JobQuery.pageLimit(query.limit);
      const items = filtered.slice(index, index + limit).map(toCompanySummary);
      return {
        companies: items,
        nextCursor: index + items.length < filtered.length ? (items.at(-1)?.id ?? null) : null,
        total: filtered.length,
      };
    }),
  );
}

export function queryCompany(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  id: string,
  query: Query.PageQuery,
) {
  return Effect.gen(function* () {
    const maps = yield* companyMapsOf(db, organizationId);
    const entry = maps.byId.get(id) ?? maps.byWatch.get(id);
    if (!entry) {
      return null;
    }
    const jobIds = entry.jobs.map((job) => job.id);
    const [jobs, contacts, applyGuide] = yield* Effect.all([
      CompanyQuery.companyJobsByIds(db, organizationId, jobIds, query),
      Contacts.contactsForJobs(db, organizationId, jobIds),
      Guides.findApplyGuide(db, organizationId, entry.name),
    ]);
    return {
      company: toCompanySummary(entry),
      ...jobs,
      contacts,
      companyApplyGuide: applyGuide ? Guides.applyGuideToRecord(applyGuide) : null,
    };
  });
}
