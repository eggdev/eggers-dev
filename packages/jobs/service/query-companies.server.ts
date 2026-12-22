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

const enCollator = new Intl.Collator('en');

type BaseCompanyTemplate = {
  readonly id: string;
  readonly name: string;
  readonly nameKey: string;
  readonly domain: string;
  readonly careers: string;
  readonly board: Query.CompanySummary['board'];
  readonly boardKey: string;
  readonly boardUrlLower: string;
  readonly metadata: Query.CompanySummary['metadata'];
  readonly searchable: string;
};

type CompanyAccumulator = {
  readonly id: string;
  readonly name: string;
  readonly domain: string;
  readonly careers: string;
  board: Query.CompanySummary['board'];
  watched: boolean;
  watch: Query.CompanySummary['watch'];
  readonly metadata: Query.CompanySummary['metadata'];
  summary: Query.CompanySummary['summary'];
  readonly jobIds: string[];
  jobCount: number;
  fitCount: number;
  bestFitRow: CompanyQuery.CompanyJobRow | null;
  bestFitScore: number;
  bestFitRatedAt: number;
  readonly searchable: string;
};

let cachedBaseDirectory: ReadonlyArray<BaseCompanyTemplate> | undefined;

function getBaseDirectory(): ReadonlyArray<BaseCompanyTemplate> {
  if (cachedBaseDirectory) {
    return cachedBaseDirectory;
  }
  const base = Companies.studioCompanies(
    Directory.getCompanyDirectory(),
    [],
    [],
    Directory.getCompanyMetadata(),
    [],
    [],
  );
  cachedBaseDirectory = base.map((company) => {
    const parsedBoard = company.board ? Boards.boardOf(company.board.url) : undefined;
    const metadata = company.metadata ?? null;
    return {
      id: company.id,
      name: company.name,
      nameKey: company.name.trim().toLowerCase(),
      domain: company.domain,
      careers: company.careers,
      board: company.board,
      boardKey: parsedBoard ? BoardSummaries.boardSummaryKeyOf(parsedBoard) : '',
      boardUrlLower: company.board ? company.board.url.toLowerCase() : '',
      metadata,
      searchable:
        `${company.name} ${company.domain} ${metadata?.headquarters ?? ''} ${metadata?.sector ?? ''}`.toLowerCase(),
    };
  });
  return cachedBaseDirectory;
}

const nameId = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9]/gu, (ch) => (ch === ' ' ? '-' : `~${ch.codePointAt(0)?.toString(16)}~`));

type CompanyMaps = {
  readonly byId: Map<string, CompanyAccumulator>;
  readonly byName: Map<string, CompanyAccumulator[]>;
  readonly byBoard: Map<string, CompanyAccumulator>;
  readonly byWatch: Map<string, CompanyAccumulator>;
  readonly summaryById: ReadonlyMap<string, BoardSummary>;
};

const summaryForBoard = (
  board: ReturnType<typeof Boards.boardOf>,
  summaryById: ReadonlyMap<string, BoardSummary>,
): BoardSummary | null =>
  board ? (summaryById.get(BoardSummaries.boardSummaryKeyOf(board)) ?? null) : null;

function toCompanySummary(entry: CompanyAccumulator): Query.CompanySummary {
  const fit = entry.bestFitRow ? JobQuery.fitOf(entry.bestFitRow) : null;
  const bestFit = fit && entry.bestFitRow ? { id: entry.bestFitRow.id, ...fit } : null;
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
    jobCount: entry.jobCount,
    fitCount: entry.fitCount,
  };
}

function addToMaps(maps: CompanyMaps, entry: CompanyAccumulator, boardUrlLower: string) {
  maps.byId.set(entry.id, entry);
  const key = entry.name.trim().toLowerCase();
  const list = maps.byName.get(key);
  if (list) {
    list.push(entry);
  } else {
    maps.byName.set(key, [entry]);
  }
  if (boardUrlLower) {
    maps.byBoard.set(boardUrlLower, entry);
  }
  return entry;
}

function createExtraEntry(
  maps: CompanyMaps,
  name: string,
  board: ReturnType<typeof Boards.boardOf>,
  provider: Query.CompanySummary['board'],
) {
  const id = board
    ? `board.${board.provider}.${board.eu ? 'eu.' : ''}${nameId(board.name)}`
    : `org.${nameId(name)}`;
  const existing = maps.byId.get(id);
  if (existing) {
    return existing;
  }
  const displayName = name.trim() || board?.name || '';
  return addToMaps(
    maps,
    {
      id,
      name: displayName,
      domain: '',
      careers: '',
      board: provider,
      watched: false,
      watch: null,
      metadata: null,
      summary: summaryForBoard(board, maps.summaryById),
      jobIds: [],
      jobCount: 0,
      fitCount: 0,
      bestFitRow: null,
      bestFitScore: Number.NEGATIVE_INFINITY,
      bestFitRatedAt: Number.NEGATIVE_INFINITY,
      searchable: `${displayName}   `.toLowerCase(),
    },
    provider ? provider.url.toLowerCase() : '',
  );
}

function findOrAddEntry(
  maps: CompanyMaps,
  name: string,
  board?: ReturnType<typeof Boards.boardOf>,
) {
  const boardUrl = board ? Boards.boardUrlOf(board) : undefined;
  const knownBoard = boardUrl ? maps.byBoard.get(boardUrl.toLowerCase()) : undefined;
  if (knownBoard) {
    return knownBoard;
  }
  const companyKey = name.trim().toLowerCase();
  const named = maps.byName.get(companyKey) ?? [];
  const same = named.length === 1 ? named[0] : undefined;
  const provider =
    board && boardUrl ? { provider: Boards.providerNames[board.provider], url: boardUrl } : null;
  if (same && (!provider || !same.board)) {
    if (provider) {
      same.board = provider;
      same.summary ??= summaryForBoard(board, maps.summaryById);
      maps.byBoard.set(provider.url.toLowerCase(), same);
    }
    return same;
  }
  return name.trim() || board ? createExtraEntry(maps, name, board, provider) : null;
}

function recordJobRow(maps: CompanyMaps, row: CompanyQuery.CompanyJobRow) {
  const board =
    Boards.boardOf(row.url) ?? Sources.boardOfJob({ postingKey: row.posting_key, url: row.url });
  const target = board
    ? findOrAddEntry(maps, row.company, board)
    : (maps.byWatch.get(row.company_id) ?? findOrAddEntry(maps, row.company));
  if (!target) {
    return;
  }
  target.jobIds.push(row.id);
  target.jobCount += 1;
  if (row.fit_state === null) {
    return;
  }
  target.fitCount += 1;
  if (row.fit_state !== 'rated') {
    return;
  }
  const score = row.score ?? 0;
  const ratedAt = row.rated_at ?? Number.NEGATIVE_INFINITY;
  if (
    !target.bestFitRow ||
    score > target.bestFitScore ||
    (score === target.bestFitScore && ratedAt > target.bestFitRatedAt)
  ) {
    target.bestFitRow = row;
    target.bestFitScore = score;
    target.bestFitRatedAt = ratedAt;
  }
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
      const maps: CompanyMaps = {
        byId: new Map(),
        byName: new Map(),
        byBoard: new Map(),
        byWatch: new Map(),
        summaryById,
      };
      for (const template of getBaseDirectory()) {
        const entry: CompanyAccumulator = {
          id: template.id,
          name: template.name,
          domain: template.domain,
          careers: template.careers,
          board: template.board,
          watched: false,
          watch: null,
          metadata: template.metadata,
          summary: template.boardKey ? (summaryById.get(template.boardKey) ?? null) : null,
          jobIds: [],
          jobCount: 0,
          fitCount: 0,
          bestFitRow: null,
          bestFitScore: Number.NEGATIVE_INFINITY,
          bestFitRatedAt: Number.NEGATIVE_INFINITY,
          searchable: template.searchable,
        };
        maps.byId.set(template.id, entry);
        const list = maps.byName.get(template.nameKey);
        if (list) {
          list.push(entry);
        } else {
          maps.byName.set(template.nameKey, [entry]);
        }
        if (template.boardUrlLower) {
          maps.byBoard.set(template.boardUrlLower, entry);
        }
      }
      for (const row of watching) {
        const watch = Jobs.companyToRecord(row);
        const target = findOrAddEntry(maps, watch.name, Boards.boardOf(watch.boardUrl));
        if (target) {
          target.watched = true;
          target.watch = watch;
          maps.byWatch.set(watch.id, target);
        }
      }
      for (const row of rows) {
        recordJobRow(maps, row);
      }
      return maps;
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
  jobs: (company: CompanyAccumulator) => company.jobCount,
  fit: (company: CompanyAccumulator) =>
    company.bestFitRow?.fit_state === 'rated' ? company.bestFitScore : -1,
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
    const [jobs, contacts, applyGuide] = yield* Effect.all([
      CompanyQuery.companyJobsByIds(db, organizationId, entry.jobIds, query),
      Contacts.contactsForJobs(db, organizationId, entry.jobIds),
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
