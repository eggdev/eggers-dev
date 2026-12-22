import * as BoardSummaries from '@repo/jobs/contract/board-summaries';
import type { BoardSummary } from '@repo/jobs/contract/board-summaries';
import * as Boards from '@repo/jobs/contract/boards';
import * as Sources from '@repo/jobs/contract/sources';
import * as Companies from '@repo/jobs/contract/studio-companies';
import * as Guides from '@repo/jobs/repo/apply-guides';
import * as Summaries from '@repo/jobs/repo/board-summaries';
import * as Contacts from '@repo/jobs/repo/contacts';
import * as Jobs from '@repo/jobs/repo/jobs';
import * as CompanyQuery from '@repo/jobs/repo/studio-companies-query';
import * as JobQuery from '@repo/jobs/repo/studio-jobs-query';
import * as Directory from '@repo/jobs/service/company-directory';
import type * as Query from '@repo/jobs/types/studio-query';
import type * as SyncDb from '@repo/sync/service/database';
import { Effect } from 'effect';

type AggregatedCompany = {
  readonly summary: Query.CompanySummary;
  readonly groups: CompanyQuery.CompanyJobGroup[];
  readonly bestFitFoundAt: number;
};

type BestFit = NonNullable<Query.CompanySummary['bestFit']>;
type BestFitCandidate = NonNullable<CompanyQuery.CompanyJobGroup['bestFit']>;

function candidateWins(
  current: BestFit,
  currentFoundAt: number,
  candidate: BestFitCandidate,
): boolean {
  if (candidate.score !== current.score) {
    return candidate.score > current.score;
  }
  if (candidate.ratedAt !== current.ratedAt) {
    return candidate.ratedAt > current.ratedAt;
  }
  if (candidate.foundAt !== currentFoundAt) {
    return candidate.foundAt > currentFoundAt;
  }
  return candidate.id < current.id;
}

function pickBetterFit(
  current: BestFit | null,
  currentFoundAt: number,
  candidate: BestFitCandidate | null,
): { readonly bestFit: BestFit | null; readonly bestFitFoundAt: number } {
  if (!candidate || candidate.state !== 'rated') {
    return { bestFit: current, bestFitFoundAt: currentFoundAt };
  }
  if (!current || current.state !== 'rated' || candidateWins(current, currentFoundAt, candidate)) {
    const { foundAt, ...fit } = candidate;
    return { bestFit: fit, bestFitFoundAt: foundAt };
  }
  return { bestFit: current, bestFitFoundAt: currentFoundAt };
}

const nameId = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9]/gu, (ch) => (ch === ' ' ? '-' : `~${ch.codePointAt(0)?.toString(16)}~`));

type CompanyMaps = {
  readonly byId: Map<string, AggregatedCompany>;
  readonly byName: Map<string, AggregatedCompany[]>;
  readonly byBoard: Map<string, AggregatedCompany>;
  readonly byWatch: Map<string, AggregatedCompany>;
  readonly summaryById: ReadonlyMap<string, BoardSummary>;
};

const summaryForBoard = (
  board: ReturnType<typeof resolveBoard>,
  summaryById: ReadonlyMap<string, BoardSummary>,
): BoardSummary | null =>
  board ? (summaryById.get(BoardSummaries.boardSummaryKeyOf(board)) ?? null) : null;

const resolveBoard = (group: CompanyQuery.CompanyJobGroup) =>
  Boards.boardOf(group.urlKey) ??
  Sources.boardOfJob({ postingKey: group.postingBoardKey, url: group.urlKey });

function putEntry(maps: CompanyMaps, entry: AggregatedCompany) {
  maps.byId.set(entry.summary.id, entry);
  const key = entry.summary.name.trim().toLowerCase();
  const list = maps.byName.get(key) ?? [];
  const nextList = list.some((item) => item.summary.id === entry.summary.id)
    ? list.map((item) => (item.summary.id === entry.summary.id ? entry : item))
    : [...list, entry];
  maps.byName.set(key, nextList);
  if (entry.summary.board) {
    maps.byBoard.set(entry.summary.board.url.toLowerCase(), entry);
  }
  if (entry.summary.watch) {
    maps.byWatch.set(entry.summary.watch.id, entry);
  }
  return entry;
}

function createExtraEntry(
  maps: CompanyMaps,
  group: CompanyQuery.CompanyJobGroup,
  board: ReturnType<typeof resolveBoard>,
  provider: Query.CompanySummary['board'],
) {
  const id = board
    ? `board.${board.provider}.${board.eu ? 'eu.' : ''}${nameId(board.name)}`
    : `org.${nameId(group.companyName)}`;
  return (
    maps.byId.get(id) ??
    putEntry(maps, {
      summary: {
        id,
        name: group.companyName.trim() || board?.name || '',
        domain: '',
        careers: '',
        board: provider,
        watched: false,
        watch: null,
        metadata: null,
        summary: summaryForBoard(board, maps.summaryById),
        bestFit: null,
        jobCount: 0,
        fitCount: 0,
      },
      groups: [],
      bestFitFoundAt: Number.NEGATIVE_INFINITY,
    })
  );
}

function findEntryForGroup(maps: CompanyMaps, group: CompanyQuery.CompanyJobGroup) {
  const board = resolveBoard(group);
  const boardUrl = board ? Boards.boardUrlOf(board) : undefined;
  const knownBoard = boardUrl ? maps.byBoard.get(boardUrl.toLowerCase()) : undefined;
  if (knownBoard) {
    return knownBoard;
  }
  if (!board && group.companyId) {
    const watched = maps.byWatch.get(group.companyId);
    if (watched) {
      return watched;
    }
  }
  const companyKey = group.companyName.trim().toLowerCase();
  const named = maps.byName.get(companyKey) ?? [];
  const same = named.length === 1 ? named[0] : undefined;
  const provider =
    board && boardUrl ? { provider: Boards.providerNames[board.provider], url: boardUrl } : null;
  if (same && (!provider || !same.summary.board)) {
    return provider
      ? putEntry(maps, {
          ...same,
          summary: {
            ...same.summary,
            board: provider,
            summary: same.summary.summary ?? summaryForBoard(board, maps.summaryById),
          },
        })
      : same;
  }
  return group.companyName.trim() || board ? createExtraEntry(maps, group, board, provider) : null;
}

function companiesOf(db: SyncDb.SqlDatabase, organizationId: string) {
  return Effect.all({
    watching: Jobs.companiesOf(db, organizationId),
    summaries: Summaries.readBoardSummaries(db, organizationId),
    groups: CompanyQuery.companyJobAggregates(db, organizationId),
  }).pipe(
    Effect.map(({ watching, summaries, groups }) => {
      const summaryRecords = summaries.map(Summaries.boardSummaryToRecord);
      const base = Companies.studioCompanies(
        Directory.companyDirectory,
        watching.map(Jobs.companyToRecord),
        [],
        Directory.companyMetadata,
        summaryRecords,
        [],
      );
      const maps: CompanyMaps = {
        byId: new Map(),
        byName: new Map(),
        byBoard: new Map(),
        byWatch: new Map(),
        summaryById: new Map(summaryRecords.map((item) => [item.id, item])),
      };
      for (const company of base) {
        putEntry(maps, {
          summary: {
            id: company.id,
            name: company.name,
            domain: company.domain,
            careers: company.careers,
            board: company.board,
            watched: company.watched,
            watch: company.watch ?? null,
            metadata: company.metadata ?? null,
            summary: company.summary ?? null,
            bestFit: null,
            jobCount: 0,
            fitCount: 0,
          },
          groups: [],
          bestFitFoundAt: Number.NEGATIVE_INFINITY,
        });
      }
      for (const group of groups) {
        const target = findEntryForGroup(maps, group);
        if (!target) {
          continue;
        }
        target.groups.push(group);
        const picked = pickBetterFit(target.summary.bestFit, target.bestFitFoundAt, group.bestFit);
        putEntry(maps, {
          summary: {
            ...target.summary,
            jobCount: target.summary.jobCount + group.jobCount,
            fitCount: target.summary.fitCount + group.fitCount,
            bestFit: picked.bestFit,
          },
          groups: target.groups,
          bestFitFoundAt: picked.bestFitFoundAt,
        });
      }
      return [...maps.byId.values()].toSorted(
        (a, b) =>
          a.summary.name.localeCompare(b.summary.name, 'en') ||
          a.summary.id.localeCompare(b.summary.id),
      );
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
  openings: (company: Query.CompanySummary) => company.summary?.totalOpenings ?? 0,
  jobs: (company: Query.CompanySummary) => company.jobCount,
  fit: (company: Query.CompanySummary) => company.bestFit?.score ?? -1,
  recent: (company: Query.CompanySummary) => Date.parse(company.summary?.checkedAt ?? '') || 0,
  size: (company: Query.CompanySummary) => sizeRank[company.metadata?.sizeBand ?? 'unknown'] ?? 0,
};

export function queryCompanies(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  query: Query.CompaniesQuery,
) {
  return companiesOf(db, organizationId).pipe(
    Effect.map((entries) => {
      const companies = entries.map((entry) => entry.summary);
      const words = query.q?.trim().toLowerCase().slice(0, 500).split(/\s+/u) ?? [];
      const sector = query.sector?.trim().toLowerCase();
      const sort = query.sort ?? 'name';
      const rank = rankers[sort];
      const ascending = query.dir ? query.dir === 'asc' : sort === 'name';
      const filtered = companies
        .filter((company) => {
          const { metadata, summary } = company;
          const searchable =
            `${company.name} ${company.domain} ${metadata?.headquarters ?? ''} ${metadata?.sector ?? ''}`.toLowerCase();
          return (
            (query.watched === undefined || company.watched === query.watched) &&
            (query.hasOpenings === undefined ||
              (summary?.totalOpenings ?? 0) > 0 === query.hasOpenings) &&
            (!sector || metadata?.sector.toLowerCase() === sector) &&
            (!query.size || (metadata?.sizeBand ?? 'unknown') === query.size) &&
            words.every((word) => searchable.includes(word))
          );
        })
        .toSorted((a, b) => {
          const primary = ascending ? rank(a) - rank(b) : rank(b) - rank(a);
          const byName =
            sort === 'name' && !ascending
              ? b.name.localeCompare(a.name, 'en')
              : a.name.localeCompare(b.name, 'en');
          return primary || byName || a.id.localeCompare(b.id);
        });
      const index = query.cursor
        ? filtered.findIndex((company) => company.id === query.cursor) + 1
        : 0;
      const limit = JobQuery.pageLimit(query.limit);
      const items = filtered.slice(index, index + limit);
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
    const entries = yield* companiesOf(db, organizationId);
    const entry = entries.find((item) => item.summary.id === id || item.summary.watch?.id === id);
    if (!entry) {
      return null;
    }
    const [jobs, contactJobIds, applyGuide] = yield* Effect.all([
      CompanyQuery.companyJobsForGroups(
        db,
        organizationId,
        entry.groups,
        entry.summary.jobCount,
        query,
      ),
      CompanyQuery.companyContactJobIds(db, organizationId, entry.groups),
      Guides.findApplyGuide(db, organizationId, entry.summary.name),
    ]);
    const contacts = yield* Contacts.contactsForJobs(db, organizationId, contactJobIds);
    return {
      company: entry.summary,
      ...jobs,
      contacts,
      companyApplyGuide: applyGuide ? Guides.applyGuideToRecord(applyGuide) : null,
    };
  });
}
