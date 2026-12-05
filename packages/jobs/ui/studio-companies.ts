import { boardOf, boardUrlOf, providerNames } from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import type { Company } from '@repo/jobs/contract/companies';
import { jobRecord, watchedCompanyRecord } from '@repo/jobs/contract/jobs';
import type { Job, WatchedCompany } from '@repo/jobs/contract/jobs';
import { boardOfJob } from '@repo/jobs/contract/sources';
import { companyDirectory, directoryBoard } from '@repo/jobs/ui/company-directory';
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
  readonly jobs: Array<Job>;
};

const nameKey = (name: string) => name.trim().toLowerCase();

/** A single route segment, preserving punctuation and non-Latin names. */
const nameId = (name: string) =>
  nameKey(name).replaceAll(/[^a-z0-9]/gu, (c) =>
    c === ' ' ? '-' : `~${c.codePointAt(0)?.toString(16)}~`,
  );

/** A board is a stronger employer identity than a display name. */
export function studioCompanies(
  directory: ReadonlyArray<Company>,
  watching: ReadonlyArray<WatchedCompany>,
  jobs: ReadonlyArray<Job>,
): ReadonlyArray<StudioCompany> {
  const all: Array<StudioCompany> = [];
  const byName = new Map<string, Array<StudioCompany>>();
  const byBoard = new Map<string, StudioCompany>();
  const byWatch = new Map<string, StudioCompany>();
  function add(company: StudioCompany) {
    const key = nameKey(company.name);
    byName.set(key, [...(byName.get(key) ?? []), company]);
    if (company.board) {
      byBoard.set(company.board.url.toLowerCase(), company);
    }
    all.push(company);
    return company;
  }
  const duplicateNames = new Set<string>();
  const names = new Set<string>();
  for (const company of directory) {
    const key = nameKey(company.name);
    if (names.has(key)) {
      duplicateNames.add(key);
    }
    names.add(key);
  }
  for (const company of directory) {
    const id = nameId(company.name);
    const board = directoryBoard(company);
    add({
      id: duplicateNames.has(nameKey(company.name))
        ? `${id}.${nameId(company.domain || board?.url || company.careers)}`
        : id,
      name: company.name,
      domain: company.domain,
      careers: company.careers,
      board,
      watched: false,
      jobs: [],
    });
  }
  function findOrAdd(name: string, board?: Board) {
    const url = board && boardUrlOf(board);
    const known = url && byBoard.get(url.toLowerCase());
    if (known) {
      return known;
    }
    const named = byName.get(nameKey(name)) ?? [];
    const same = named.length === 1 ? named[0] : undefined;
    const provider = board && url ? { provider: providerNames[board.provider], url } : null;
    if (same && (!provider || !same.board)) {
      if (provider) {
        same.board = provider;
        byBoard.set(provider.url.toLowerCase(), same);
      }
      return same;
    }
    if (!name.trim() && !board) {
      return null;
    }
    const id = board
      ? `board.${board.provider}.${board.eu ? 'eu.' : ''}${nameId(board.name)}`
      : `org.${nameId(name)}`;
    const existing = named.find((company) => company.id === id);
    return (
      existing ??
      add({
        id,
        name: name.trim() || board?.name || '',
        domain: '',
        careers: '',
        board: provider,
        watched: false,
        jobs: [],
      })
    );
  }
  for (const watch of watching) {
    const company = findOrAdd(watch.name, boardOf(watch.boardUrl));
    if (company) {
      company.watched = true;
      byWatch.set(watch.id, company);
    }
  }
  for (const job of jobs) {
    const board = boardOf(job.url) ?? boardOfJob(job);
    const company = board
      ? findOrAdd(job.company, board)
      : (byWatch.get(job.companyId) ?? findOrAdd(job.company));
    company?.jobs.push(job);
  }
  return all.toSorted((a, b) => a.name.localeCompare(b.name, 'en') || a.id.localeCompare(b.id));
}

export function useStudioCompanies() {
  const watching = useRecords(watchedCompanyRecord);
  const jobs = useRecords(jobRecord);
  return useMemo(() => studioCompanies(companyDirectory, watching, jobs), [watching, jobs]);
}
