import { boardOpeningsFields } from '@repo/jobs/contract/board-openings';
import type { BoardOpenings } from '@repo/jobs/contract/board-openings';
import { readBoardOpenings as route } from '@repo/jobs/contract/jobs';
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
