import * as BoardSummaries from '@repo/jobs/contract/board-summaries';
import type { BoardSummary } from '@repo/jobs/contract/board-summaries';
import * as Boards from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import type { Company } from '@repo/jobs/contract/companies';
import { directoryBoard } from '@repo/jobs/contract/company-board';
import type { CompanyMetadata } from '@repo/jobs/contract/company-metadata';
import type { Fit, Job, WatchedCompany } from '@repo/jobs/contract/jobs';
import * as Sources from '@repo/jobs/contract/sources';

export type CompanyBoard = NonNullable<ReturnType<typeof directoryBoard>>;

export type JobIdentity = Pick<Job, 'id' | 'company' | 'companyId' | 'url' | 'postingKey'>;
export type FitIdentity = Pick<Fit, 'id' | 'state' | 'score' | 'ratedAt' | 'depth'>;

export type BaseCompanyTemplate = {
  readonly id: string;
  readonly name: string;
  readonly nameKey: string;
  readonly domain: string;
  readonly careers: string;
  readonly board: CompanyBoard | null;
  readonly boardKey: string;
  readonly boardUrlLower: string;
  readonly metadata: CompanyMetadata | null;
  readonly searchable: string;
};

export type CompanyBucket<J extends JobIdentity, F> = {
  readonly id: string;
  readonly name: string;
  readonly domain: string;
  readonly careers: string;
  board: CompanyBoard | null;
  watched: boolean;
  watch: WatchedCompany | null;
  readonly metadata: CompanyMetadata | null;
  summary: BoardSummary | null;
  readonly jobs: J[];
  readonly fits: F[];
  bestFit: F | null;
  readonly searchable: string;
};

export type StudioCompany<J extends JobIdentity = Job, F extends FitIdentity = Fit> = {
  readonly id: string;
  readonly name: string;
  readonly domain: string;
  readonly careers: string;
  board: CompanyBoard | null;
  watched: boolean;
  watch?: WatchedCompany | undefined;
  metadata?: CompanyMetadata | undefined;
  summary?: BoardSummary | undefined;
  readonly jobs: J[];
  readonly fits: F[];
  bestFit?: F | undefined;
};

const emptyMetadata: ReadonlyMap<string, CompanyMetadata> = new Map();

const nameKey = (name: string) => name.trim().toLowerCase();

/** A single route segment, preserving punctuation and non-Latin names. */
const nameId = (name: string) =>
  nameKey(name).replaceAll(/[^a-z0-9]/gu, (c) =>
    c === ' ' ? '-' : `~${c.codePointAt(0)?.toString(16)}~`,
  );

function betterFit<F extends FitIdentity>(current: F | null, candidate: F): F | null {
  if (candidate.state !== 'rated') {
    return current;
  }
  if (!current || current.state !== 'rated') {
    return candidate;
  }
  if (candidate.score !== current.score) {
    return candidate.score > current.score ? candidate : current;
  }
  const candDeep = candidate.depth !== 'quick';
  const curDeep = current.depth !== 'quick';
  if (candDeep !== curDeep) {
    return candDeep ? candidate : current;
  }
  return candidate.ratedAt > current.ratedAt ? candidate : current;
}

function summaryForBoard(
  board: Board | undefined,
  bySummaryId: ReadonlyMap<string, BoardSummary>,
): BoardSummary | null {
  return board ? (bySummaryId.get(BoardSummaries.boardSummaryKeyOf(board)) ?? null) : null;
}

function duplicateNameKeys(directory: ReadonlyArray<Company>): Set<string> {
  const duplicateNames = new Set<string>();
  const names = new Set<string>();
  for (const company of directory) {
    const key = nameKey(company.name);
    if (names.has(key)) {
      duplicateNames.add(key);
    }
    names.add(key);
  }
  return duplicateNames;
}

/** Builds reusable base directory templates with stable route IDs and search text. */
export function buildBaseCompanyDirectory(
  directory: ReadonlyArray<Company>,
  metadata: ReadonlyMap<string, CompanyMetadata> = emptyMetadata,
): ReadonlyArray<BaseCompanyTemplate> {
  const duplicates = duplicateNameKeys(directory);
  return directory.map((company) => {
    const baseId = nameId(company.name);
    const board = directoryBoard(company);
    const parsedBoard = board ? Boards.boardOf(board.url) : undefined;
    const domain = company.domain.trim().toLowerCase();
    const key = nameKey(company.name);
    const meta = domain ? (metadata.get(domain) ?? null) : null;
    return {
      id: duplicates.has(key)
        ? `${baseId}.${nameId(company.domain || board?.url || company.careers)}`
        : baseId,
      name: company.name,
      nameKey: key,
      domain: company.domain,
      careers: company.careers,
      board,
      boardKey: parsedBoard ? BoardSummaries.boardSummaryKeyOf(parsedBoard) : '',
      boardUrlLower: parsedBoard ? Boards.boardUrlOf(parsedBoard).toLowerCase() : '',
      metadata: meta,
      searchable:
        `${company.name} ${company.domain} ${meta?.headquarters ?? ''} ${meta?.sector ?? ''}`.toLowerCase(),
    };
  });
}

/** Mutable company index sharing identity, board-merging, and best-fit accumulation. */
export function createCompanyIndex<J extends JobIdentity, F>(
  templates: ReadonlyArray<BaseCompanyTemplate>,
  summaryById: ReadonlyMap<string, BoardSummary>,
  pickBetterFit: (current: F | null, candidate: F) => F | null,
) {
  const byId = new Map<string, CompanyBucket<J, F>>();
  const byName = new Map<string, CompanyBucket<J, F>[]>();
  const byBoard = new Map<string, CompanyBucket<J, F>>();
  const byWatch = new Map<string, CompanyBucket<J, F>>();

  function addToMaps(entry: CompanyBucket<J, F>, boardUrlLower: string) {
    byId.set(entry.id, entry);
    const key = nameKey(entry.name);
    const list = byName.get(key);
    if (list) {
      list.push(entry);
    } else {
      byName.set(key, [entry]);
    }
    if (boardUrlLower) {
      byBoard.set(boardUrlLower, entry);
    }
    return entry;
  }

  for (const template of templates) {
    addToMaps(
      {
        id: template.id,
        name: template.name,
        domain: template.domain,
        careers: template.careers,
        board: template.board,
        watched: false,
        watch: null,
        metadata: template.metadata,
        summary: template.boardKey ? (summaryById.get(template.boardKey) ?? null) : null,
        jobs: [],
        fits: [],
        bestFit: null,
        searchable: template.searchable,
      },
      template.boardUrlLower,
    );
  }

  function createExtra(name: string, board: Board | undefined, provider: CompanyBoard | null) {
    const id = board
      ? `board.${board.provider}.${board.eu ? 'eu.' : ''}${nameId(board.name)}`
      : `org.${nameId(name)}`;
    const existing = byId.get(id);
    if (existing) {
      return existing;
    }
    const displayName = name.trim() || board?.name || '';
    return addToMaps(
      {
        id,
        name: displayName,
        domain: '',
        careers: '',
        board: provider,
        watched: false,
        watch: null,
        metadata: null,
        summary: summaryForBoard(board, summaryById),
        jobs: [],
        fits: [],
        bestFit: null,
        searchable: `${displayName}   `.toLowerCase(),
      },
      provider ? provider.url.toLowerCase() : '',
    );
  }

  function findOrAdd(name: string, board?: Board) {
    const url = board ? Boards.boardUrlOf(board) : undefined;
    const known = url ? byBoard.get(url.toLowerCase()) : undefined;
    if (known) {
      return known;
    }
    const named = byName.get(nameKey(name)) ?? [];
    const same = named.length === 1 ? named[0] : undefined;
    const provider = board && url ? { provider: Boards.providerNames[board.provider], url } : null;
    if (same && (!provider || !same.board)) {
      if (provider) {
        same.board = provider;
        same.summary ??= summaryForBoard(board, summaryById);
        byBoard.set(provider.url.toLowerCase(), same);
      }
      return same;
    }
    return name.trim() || board ? createExtra(name, board, provider) : null;
  }

  function addWatch(watch: WatchedCompany) {
    const company = findOrAdd(watch.name, Boards.boardOf(watch.boardUrl));
    if (company) {
      company.watched = true;
      company.watch = watch;
      byWatch.set(watch.id, company);
    }
  }

  function recordJob(job: J, fit?: F) {
    const board = Boards.boardOf(job.url) ?? Sources.boardOfJob(job);
    const company = board
      ? findOrAdd(job.company, board)
      : (byWatch.get(job.companyId) ?? findOrAdd(job.company));
    if (!company) {
      return;
    }
    company.jobs.push(job);
    if (fit !== undefined) {
      company.fits.push(fit);
      company.bestFit = pickBetterFit(company.bestFit, fit);
    }
  }

  return { byId, byWatch, addWatch, recordJob };
}

/** A board is a stronger employer identity than a display name. */
export function studioCompanies<J extends JobIdentity, F extends FitIdentity = Fit>(
  directory: ReadonlyArray<Company>,
  watching: ReadonlyArray<WatchedCompany>,
  jobs: ReadonlyArray<J>,
  metadata: ReadonlyMap<string, CompanyMetadata> = emptyMetadata,
  summaries: ReadonlyArray<BoardSummary> = [],
  fits: ReadonlyArray<F> = [],
): ReadonlyArray<StudioCompany<J, F>> {
  const summaryById = new Map<string, BoardSummary>(summaries.map((item) => [item.id, item]));
  const fitByJob = new Map<string, F>(fits.map((fit) => [fit.id, fit]));
  const index = createCompanyIndex<J, F>(
    buildBaseCompanyDirectory(directory, metadata),
    summaryById,
    betterFit,
  );
  for (const watch of watching) {
    index.addWatch(watch);
  }
  for (const job of jobs) {
    index.recordJob(job, fitByJob.get(job.id));
  }
  return [...index.byId.values()]
    .map((entry): StudioCompany<J, F> => ({
      id: entry.id,
      name: entry.name,
      domain: entry.domain,
      careers: entry.careers,
      board: entry.board,
      watched: entry.watched,
      ...(entry.watch ? { watch: entry.watch } : {}),
      ...(entry.metadata ? { metadata: entry.metadata } : {}),
      ...(entry.summary ? { summary: entry.summary } : {}),
      jobs: entry.jobs,
      fits: entry.fits,
      ...(entry.bestFit ? { bestFit: entry.bestFit } : {}),
    }))
    .toSorted((a, b) => a.name.localeCompare(b.name, 'en') || a.id.localeCompare(b.id));
}
