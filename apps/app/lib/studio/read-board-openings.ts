import {
  boardOpeningsFields,
  readBoardOpenings as route,
} from '@repo/jobs/contract/board-openings';
import type { BoardOpenings } from '@repo/jobs/contract/board-openings';
import {
  boardCompanySearchFields,
  boardOpeningSearchFields,
  searchBoardOpenings as searchRoute,
  searchParamsOf,
} from '@repo/jobs/contract/board-search';
import type {
  BoardCompanySearchResult,
  BoardOpeningSearchResult,
  BoardSearchQuery,
} from '@repo/jobs/contract/board-search';
import { matches } from '@repo/sync/contract/fields';

import { socketHeaders, studioApiPath } from '@/lib/server';

/** The transient board read shares the Studio's origin and owner session. */
export async function readBoardOpenings(url: string, signal: AbortSignal): Promise<BoardOpenings> {
  const response = await fetch(studioApiPath(`${route.path}?url=${encodeURIComponent(url)}`), {
    signal,
    headers: { accept: 'application/json', ...socketHeaders() },
  });
  const body: unknown = await response.json();
  if (response.ok && matches(boardOpeningsFields, body)) {
    return body;
  }
  throw new Error('The job board could not be read.');
}

/** Searches and paginates server-indexed openings across all boards. */
export async function searchBoardOpenings(
  query: BoardSearchQuery,
  signal: AbortSignal,
): Promise<BoardOpeningSearchResult> {
  const params = searchParamsOf({ ...query, mode: 'openings' });
  const response = await fetch(studioApiPath(`${searchRoute.path}?${params.toString()}`), {
    signal,
    headers: { accept: 'application/json', ...socketHeaders() },
  });
  const body: unknown = await response.json();
  if (response.ok && matches(boardOpeningSearchFields, body)) {
    return body;
  }
  throw new Error('Indexed job openings could not be searched.');
}

/** Searches and aggregates matching indexed openings per company. */
export async function searchBoardCompanies(
  query: BoardSearchQuery,
  signal: AbortSignal,
): Promise<BoardCompanySearchResult> {
  const params = searchParamsOf({ ...query, mode: 'companies' });
  const response = await fetch(studioApiPath(`${searchRoute.path}?${params.toString()}`), {
    signal,
    headers: { accept: 'application/json', ...socketHeaders() },
  });
  const body: unknown = await response.json();
  if (response.ok && matches(boardCompanySearchFields, body)) {
    return body;
  }
  throw new Error('Company job matches could not be loaded.');
}
