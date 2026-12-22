import { Actors } from '@repo/identity/service/actors';
import * as Applications from '@repo/jobs/contract/applications';
import * as BoardSearch from '@repo/jobs/contract/board-search';
import type { BoardSearchQuery, OpeningSortColumn } from '@repo/jobs/contract/board-search';
import * as CompanyMetadata from '@repo/jobs/contract/company-metadata';
import * as BoardOpeningsSearch from '@repo/jobs/repo/board-openings-search';
import * as DirectoryBoards2 from '@repo/jobs/service/directory-boards';
import * as Database2 from '@repo/sync/service/database';
import * as Routes from '@repo/sync/service/routes';
import { Clock, Effect } from 'effect';
import { HttpServerResponse } from 'effect/http';

const headers = { 'cache-control': 'private, no-store' };
const postedOptions = new Set(['24h', '7d', '14d', '30d']);

function parseSearchQuery(params: URLSearchParams): BoardSearchQuery {
  const rawMode = params.get('mode');
  const rawWorkplace = params.get('workplace') ?? '';
  const rawPosted = params.get('posted') ?? '';
  const rawSize = params.get('size') ?? '';
  const rawSort = params.get('sort') ?? '';
  const rawDir = params.get('dir');
  const rawPage = Math.trunc(Number(params.get('page') ?? '0'));
  const rawPageSize = params.get('pageSize') ? Math.trunc(Number(params.get('pageSize') ?? '')) : 0;

  const workplace = Applications.workplaces.find((item) => item === rawWorkplace);
  const posted = postedOptions.has(rawPosted) ? rawPosted : undefined;
  const size = CompanyMetadata.sizeBands.find((item) => item === rawSize);
  const sort: OpeningSortColumn | undefined = BoardSearch.openingSortColumns.find(
    (col) => col === rawSort,
  );
  const dir = rawDir === 'asc' || rawDir === 'desc' ? rawDir : undefined;

  return {
    mode: rawMode === 'companies' ? 'companies' : 'openings',
    q: params.get('q') ?? '',
    softwareOnly: params.get('softwareOnly') === 'true',
    workplace,
    posted,
    size,
    hasPay: params.get('hasPay') === 'true',
    boardId: params.get('boardId') ?? '',
    sort,
    dir,
    page: Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 0,
    pageSize: Number.isFinite(rawPageSize) && rawPageSize > 0 ? rawPageSize : undefined,
  };
}

/** Searches and filters server-indexed ATS openings or company match rollups for the owner. */
export const searchBoardOpeningsRoute = Routes.defineRoute(
  BoardSearch.searchBoardOpenings,
  (request) =>
    Effect.gen(function* () {
      const actor = yield* (yield* Actors).fromHeaders(request.headers);
      const db = yield* Database2.Database;
      const directoryBoards = yield* DirectoryBoards2.DirectoryBoards;
      const now = yield* Clock.currentTimeMillis;
      const params = new URL(request.url, 'http://studio.local').searchParams;
      const query = parseSearchQuery(params);

      if (query.mode === 'companies') {
        const companies = yield* BoardOpeningsSearch.queryBoardCompanyMatches(
          db,
          actor.organizationId,
          query,
          directoryBoards,
          now,
        );
        return HttpServerResponse.jsonUnsafe(companies, { headers });
      }

      const openings = yield* BoardOpeningsSearch.queryBoardOpenings(
        db,
        actor.organizationId,
        query,
        directoryBoards,
        now,
      );
      return HttpServerResponse.jsonUnsafe(openings, { headers });
    }),
);
