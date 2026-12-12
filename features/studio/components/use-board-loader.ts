import type { CompanyTableRow } from '@features/studio/components/companies-model';
import type { BoardLoadState } from '@features/studio/components/companies-nested-jobs';
import { isLiveCacheStale } from '@features/studio/components/companies-sort';
import type { BoardOpenings } from '@repo/jobs/contract/board-openings';
import type { BoardOpeningSearchResult, BoardSearchQuery } from '@repo/jobs/contract/board-search';
import { boardOf, boardUrlOf } from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import { useCallback, useMemo, useRef, useState } from 'react';

export type BoardReader = (url: string, signal: AbortSignal) => Promise<BoardOpenings>;
export type BoardOpeningsSearcher = (
  query: BoardSearchQuery,
  signal: AbortSignal,
) => Promise<BoardOpeningSearchResult>;

function toBoardOpenings(
  result: BoardOpeningSearchResult,
  fallbackCheckedAt: string,
): BoardOpenings {
  return {
    checkedAt: result.openings[0]?.checkedAt || fallbackCheckedAt,
    openings: result.openings.map((item) => ({
      id: item.id,
      title: item.title,
      place: item.place,
      department: item.department,
      workplace: item.workplace,
      postedAt: item.postedAt,
      pay: item.pay,
      url: item.url,
      uniqueName: item.uniqueName,
      uniqueUrl: item.uniqueUrl,
    })),
  };
}

function freshStored(
  prevLive: BoardOpenings | null | undefined,
  summary: CompanyTableRow['company']['summary'],
) {
  return prevLive && !isLiveCacheStale(prevLive, summary) ? prevLive : null;
}

function boardTargetOf(
  row: CompanyTableRow,
  force: boolean,
  readBoardOpenings: BoardReader | undefined,
  searchBoardOpenings: BoardOpeningsSearcher | undefined,
): Board | null {
  if (!row.company.board) {
    return null;
  }
  const board = boardOf(row.company.board.url);
  if (!board) {
    return null;
  }
  if (!readBoardOpenings && (!row.company.summary || !searchBoardOpenings || force)) {
    return null;
  }
  return board;
}

const indexedBoardPageSize = 500;

async function loadIndexedBoard(
  boardId: string,
  summary: NonNullable<CompanyTableRow['company']['summary']>,
  searchBoardOpenings: BoardOpeningsSearcher,
  signal: AbortSignal,
): Promise<BoardOpenings | null> {
  const first = await searchBoardOpenings(
    { mode: 'openings', boardId, page: 0, pageSize: indexedBoardPageSize },
    signal,
  );
  if (first.total === 0) {
    return summary.totalOpenings === 0 ? toBoardOpenings(first, summary.checkedAt) : null;
  }
  if (first.openings.length === 0) {
    return null;
  }
  const pageSize = Math.max(1, first.pageSize);
  const pageCount = Math.ceil(first.total / pageSize);
  const byId = new Map(first.openings.map((item) => [item.id, item]));
  const firstCheckedAt = first.openings[0]?.checkedAt || '';

  for (let page = 1; page < pageCount; page += 1) {
    if (signal.aborted) {
      return null;
    }
    const next = await searchBoardOpenings({ mode: 'openings', boardId, page, pageSize }, signal);
    const nextCheckedAt = next.openings[0]?.checkedAt || '';
    if (
      next.total !== first.total ||
      (firstCheckedAt && nextCheckedAt && nextCheckedAt !== firstCheckedAt)
    ) {
      return null;
    }
    for (const item of next.openings) {
      byId.set(item.id, item);
    }
    if (next.openings.length === 0) {
      break;
    }
  }

  if (byId.size < first.total) {
    return null;
  }
  const openings = [...byId.values()];
  return toBoardOpenings({ ...first, total: openings.length, openings }, summary.checkedAt);
}

/**
 * Manages per-company drawer reads for `CompaniesScreen`, serving indexed boards instantaneously
 * from SQLite when available and falling back to live ATS fetches when unindexed or refreshing.
 */
export function useBoardLoader({
  readBoardOpenings,
  searchBoardOpenings,
}: {
  readonly readBoardOpenings?: BoardReader;
  readonly searchBoardOpenings?: BoardOpeningsSearcher;
}) {
  const [liveReadSeq, setLiveReadSeq] = useState(0);
  const [boardStates, setBoardStates] = useState<ReadonlyMap<string, BoardLoadState>>(
    () => new Map(),
  );
  const controllers = useRef<Map<string, AbortController>>(new Map());

  const cancelPendingBoards = useCallback(() => {
    if (controllers.current.size === 0) {
      return;
    }
    const abortedKeys = new Set(controllers.current.keys());
    for (const controller of controllers.current.values()) {
      controller.abort();
    }
    controllers.current.clear();
    setBoardStates((prev) => {
      let changed = false;
      const next = new Map(prev);
      for (const key of abortedKeys) {
        const entry = next.get(key);
        if (entry?.status === 'loading') {
          next.set(key, { status: entry.live ? 'ready' : 'idle', live: entry.live });
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  const liveReadsMap = useMemo(
    () =>
      new Map(
        [...boardStates.entries()]
          .filter((entry): entry is [string, BoardLoadState & { readonly live: BoardOpenings }] =>
            Boolean(entry[1].live),
          )
          .map(([url, state]) => [url, state.live]),
      ),
    [boardStates],
  );

  async function readRowBoard(
    row: CompanyTableRow,
    board: Board,
    signal: AbortSignal,
    force: boolean,
  ): Promise<BoardOpenings> {
    if (!force && row.company.summary && row.boardId && searchBoardOpenings) {
      const indexed = await loadIndexedBoard(
        row.boardId,
        row.company.summary,
        searchBoardOpenings,
        signal,
      );
      if (indexed) {
        return indexed;
      }
    }
    if (!readBoardOpenings) {
      throw new Error('The job board reader is unavailable.');
    }
    const live = await readBoardOpenings(boardUrlOf(board), signal);
    setLiveReadSeq((count) => count + 1);
    return live;
  }

  function releaseController(key: string, controller: AbortController) {
    if (controllers.current.get(key) === controller) {
      controllers.current.delete(key);
    }
  }

  async function fetchBoard(row: CompanyTableRow, force = false) {
    const board = boardTargetOf(row, force, readBoardOpenings, searchBoardOpenings);
    if (!board) {
      return;
    }
    const key = boardUrlOf(board).toLowerCase();
    const existing = boardStates.get(key);
    const freshLive = Boolean(
      existing?.live && !isLiveCacheStale(existing.live, row.company.summary),
    );
    const inFlight = existing?.status === 'loading' && controllers.current.has(key);
    if (!force && (inFlight || freshLive)) {
      return;
    }
    controllers.current.get(key)?.abort();
    const controller = new AbortController();
    controllers.current.set(key, controller);
    setBoardStates(
      (prev) =>
        new Map([
          ...prev,
          [key, { status: 'loading', live: freshStored(prev.get(key)?.live, row.company.summary) }],
        ]),
    );
    try {
      const live = await readRowBoard(row, board, controller.signal, force);
      releaseController(key, controller);
      if (!controller.signal.aborted) {
        setBoardStates((prev) => new Map([...prev, [key, { status: 'ready', live }]]));
      }
    } catch {
      releaseController(key, controller);
      if (!controller.signal.aborted) {
        setBoardStates(
          (prev) =>
            new Map([
              ...prev,
              [
                key,
                { status: 'failed', live: freshStored(prev.get(key)?.live, row.company.summary) },
              ],
            ]),
        );
      }
    }
  }

  return { boardStates, liveReadsMap, liveReadSeq, cancelPendingBoards, fetchBoard };
}
