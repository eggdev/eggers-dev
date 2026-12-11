import { boardSummaryKeyOf, boardSummaryRecord } from '@repo/jobs/contract/board-summaries';
import type { BoardSummary } from '@repo/jobs/contract/board-summaries';
import { boardOf, boardUrlOf, providerNames } from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import type { Company } from '@repo/jobs/contract/companies';
import type { CompanyMetadata } from '@repo/jobs/contract/company-metadata';
import { fitRecord, jobRecord, watchedCompanyRecord } from '@repo/jobs/contract/jobs';
import type { Fit, Job, WatchedCompany } from '@repo/jobs/contract/jobs';
import { boardOfJob } from '@repo/jobs/contract/sources';
import { companyDirectory, companyMetadata, directoryBoard } from '@repo/jobs/ui/company-directory';
import { useRecords } from '@repo/sync/ui/sync-provider';
import { useMemo } from 'react';

type CompanyBoard = NonNullable<ReturnType<typeof directoryBoard>>;

export type StudioCompany = {
  readonly id: string;
  readonly name: string;
  readonly domain: string;
  readonly careers: string;
  board: CompanyBoard | null;
  watched: boolean;
  watch?: WatchedCompany;
  metadata?: CompanyMetadata;
  summary?: BoardSummary;
  readonly jobs: Array<Job>;
  readonly fits: Array<Fit>;
  bestFit?: Fit;
};

const emptyMetadata: ReadonlyMap<string, CompanyMetadata> = new Map();

const nameKey = (name: string) => name.trim().toLowerCase();

/** A single route segment, preserving punctuation and non-Latin names. */
const nameId = (name: string) =>
  nameKey(name).replaceAll(/[^a-z0-9]/gu, (c) =>
    c === ' ' ? '-' : `~${c.codePointAt(0)?.toString(16)}~`,
  );

function betterFit(current: Fit | undefined, candidate: Fit): Fit | undefined {
  if (candidate.state !== 'rated') {
    return current;
  }
  if (!current || current.state !== 'rated') {
    return candidate;
  }
  if (candidate.score !== current.score) {
    return candidate.score > current.score ? candidate : current;
  }
  return candidate.ratedAt > current.ratedAt ? candidate : current;
}

function summaryForBoard(
  board: Board | undefined,
  bySummaryId: ReadonlyMap<string, BoardSummary>,
): BoardSummary | undefined {
  return board ? bySummaryId.get(boardSummaryKeyOf(board)) : undefined;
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

function buildDirectoryEntry(
  company: Company,
  duplicates: ReadonlySet<string>,
  metadata: ReadonlyMap<string, CompanyMetadata>,
  summaryById: ReadonlyMap<string, BoardSummary>,
): StudioCompany {
  const baseId = nameId(company.name);
  const board = directoryBoard(company);
  const parsedBoard = board ? boardOf(board.url) : undefined;
  const domain = company.domain.trim().toLowerCase();
  const key = nameKey(company.name);
  return {
    id: duplicates.has(key)
      ? `${baseId}.${nameId(company.domain || board?.url || company.careers)}`
      : baseId,
    name: company.name,
    domain: company.domain,
    careers: company.careers,
    board,
    watched: false,
    metadata: domain ? metadata.get(domain) : undefined,
    summary: summaryForBoard(parsedBoard, summaryById),
    jobs: [],
    fits: [],
  };
}

/** A board is a stronger employer identity than a display name. */
export function studioCompanies(
  directory: ReadonlyArray<Company>,
  watching: ReadonlyArray<WatchedCompany>,
  jobs: ReadonlyArray<Job>,
  metadata: ReadonlyMap<string, CompanyMetadata> = emptyMetadata,
  summaries: ReadonlyArray<BoardSummary> = [],
  fits: ReadonlyArray<Fit> = [],
): ReadonlyArray<StudioCompany> {
  const all: Array<StudioCompany> = [];
  const byName = new Map<string, Array<StudioCompany>>();
  const byBoard = new Map<string, StudioCompany>();
  const byWatch = new Map<string, StudioCompany>();
  const summaryById = new Map<string, BoardSummary>(summaries.map((item) => [item.id, item]));
  const fitByJob = new Map<string, Fit>(fits.map((fit) => [fit.id, fit]));

  function add(company: StudioCompany) {
    const key = nameKey(company.name);
    byName.set(key, [...(byName.get(key) ?? []), company]);
    if (company.board) {
      byBoard.set(company.board.url.toLowerCase(), company);
    }
    all.push(company);
    return company;
  }

  const duplicates = duplicateNameKeys(directory);
  for (const company of directory) {
    add(buildDirectoryEntry(company, duplicates, metadata, summaryById));
  }

  function createExtraCompany(
    name: string,
    board: Board | undefined,
    provider: CompanyBoard | null,
  ) {
    const id = board
      ? `board.${board.provider}.${board.eu ? 'eu.' : ''}${nameId(board.name)}`
      : `org.${nameId(name)}`;
    return (
      (byName.get(nameKey(name)) ?? []).find((company) => company.id === id) ??
      add({
        id,
        name: name.trim() || board?.name || '',
        domain: '',
        careers: '',
        board: provider,
        watched: false,
        summary: summaryForBoard(board, summaryById),
        jobs: [],
        fits: [],
      })
    );
  }

  function findOrAdd(name: string, board?: Board) {
    const url = board ? boardUrlOf(board) : undefined;
    const known = url ? byBoard.get(url.toLowerCase()) : undefined;
    if (known) {
      return known;
    }
    const named = byName.get(nameKey(name)) ?? [];
    const same = named.length === 1 ? named[0] : undefined;
    const provider = board && url ? { provider: providerNames[board.provider], url } : null;
    if (same && (!provider || !same.board)) {
      if (provider) {
        same.board = provider;
        same.summary ??= summaryForBoard(board, summaryById);
        byBoard.set(provider.url.toLowerCase(), same);
      }
      return same;
    }
    return name.trim() || board ? createExtraCompany(name, board, provider) : null;
  }

  for (const watch of watching) {
    const company = findOrAdd(watch.name, boardOf(watch.boardUrl));
    if (company) {
      company.watched = true;
      company.watch = watch;
      byWatch.set(watch.id, company);
    }
  }

  for (const job of jobs) {
    const board = boardOf(job.url) ?? boardOfJob(job);
    const company = board
      ? findOrAdd(job.company, board)
      : (byWatch.get(job.companyId) ?? findOrAdd(job.company));
    if (company) {
      company.jobs.push(job);
      const fit = fitByJob.get(job.id);
      if (fit) {
        company.fits.push(fit);
        company.bestFit = betterFit(company.bestFit, fit);
      }
    }
  }

  return all.toSorted((a, b) => a.name.localeCompare(b.name, 'en') || a.id.localeCompare(b.id));
}

export function useStudioCompanies() {
  const watching = useRecords(watchedCompanyRecord);
  const jobs = useRecords(jobRecord);
  const summaries = useRecords(boardSummaryRecord);
  const fits = useRecords(fitRecord);
  return useMemo(
    () => studioCompanies(companyDirectory, watching, jobs, companyMetadata, summaries, fits),
    [watching, jobs, summaries, fits],
  );
}
