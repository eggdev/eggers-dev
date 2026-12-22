import * as Applications from '@repo/jobs/contract/applications';
import * as Fields from '@repo/sync/contract/fields';
import type { TypeOf } from '@repo/sync/contract/fields';
import { route } from '@repo/sync/contract/route';

export const indexedOpeningFields = {
  boardId: 'string',
  boardUrl: 'string',
  companyName: 'string',
  id: 'string',
  title: 'string',
  department: 'string',
  place: 'string',
  workplace: 'string',
  postedAt: 'string',
  pay: 'string',
  url: 'string',
  isSoftware: 'boolean',
  checkedAt: 'string',
  uniqueName: 'boolean?',
  uniqueUrl: 'boolean?',
} as const;

export const boardOpeningSearchFields = {
  total: 'integer',
  totalBoards: 'integer',
  indexedBoards: 'integer',
  indexedOpenings: 'integer',
  indexedSweOpenings: 'integer',
  page: 'integer',
  pageSize: 'integer',
  openings: Fields.list(Fields.shape(indexedOpeningFields)),
} as const;

export type IndexedOpening = TypeOf<typeof indexedOpeningFields>;
export type BoardOpeningSearchResult = TypeOf<typeof boardOpeningSearchFields>;

export const companyMatchSampleFields = {
  id: 'string',
  title: 'string',
  place: 'string',
  workplace: 'string',
  postedAt: 'string',
  pay: 'string',
  url: 'string',
  isSoftware: 'boolean',
} as const;

export const companyOpeningMatchFields = {
  boardId: 'string',
  boardUrl: 'string',
  matchingCount: 'integer',
  matchingSweCount: 'integer',
  newestMatchAt: 'string',
  workplaces: Fields.list(Fields.oneOf(...Applications.workplaces)),
  paySummary: 'string',
  sampleOpenings: Fields.list(Fields.shape(companyMatchSampleFields)),
} as const;

export const boardCompanySearchFields = {
  indexedBoards: 'integer',
  indexedOpenings: 'integer',
  indexedSweOpenings: 'integer',
  totalMatchingOpenings: 'integer',
  indexedBoardIds: Fields.list('string'),
  matches: Fields.list(Fields.shape(companyOpeningMatchFields)),
} as const;

export type CompanyMatchSample = TypeOf<typeof companyMatchSampleFields>;
export type CompanyOpeningMatch = TypeOf<typeof companyOpeningMatchFields>;
export type BoardCompanySearchResult = TypeOf<typeof boardCompanySearchFields>;

export const openingSortColumns = ['newest', 'company', 'title', 'pay'] as const;
export type OpeningSortColumn = (typeof openingSortColumns)[number];

export type BoardSearchMode = 'openings' | 'companies';

export type BoardSearchQuery = {
  readonly mode?: BoardSearchMode | undefined;
  readonly q?: string | undefined;
  readonly softwareOnly?: boolean | undefined;
  readonly workplace?: string | undefined;
  readonly posted?: string | undefined;
  readonly size?: string | undefined;
  readonly hasPay?: boolean | undefined;
  readonly boardId?: string | undefined;
  readonly sort?: OpeningSortColumn | undefined;
  readonly dir?: 'asc' | 'desc' | undefined;
  readonly page?: number | undefined;
  readonly pageSize?: number | undefined;
};

/** Builds query parameters for `GET /studio/boards/search`, omitting default/empty values. */
export function searchParamsOf(query: BoardSearchQuery): URLSearchParams {
  const params = new URLSearchParams();
  if (query.mode) {
    params.set('mode', query.mode);
  }
  if (query.q?.trim()) {
    params.set('q', query.q.trim());
  }
  if (query.softwareOnly) {
    params.set('softwareOnly', 'true');
  }
  if (query.workplace && query.workplace !== 'all') {
    params.set('workplace', query.workplace);
  }
  if (query.posted && query.posted !== 'any') {
    params.set('posted', query.posted);
  }
  if (query.size && query.size !== 'all') {
    params.set('size', query.size);
  }
  if (query.hasPay) {
    params.set('hasPay', 'true');
  }
  if (query.boardId) {
    params.set('boardId', query.boardId);
  }
  if (query.sort) {
    params.set('sort', query.sort);
  }
  if (query.dir) {
    params.set('dir', query.dir);
  }
  if (query.page !== undefined && query.page > 0) {
    params.set('page', String(query.page));
  }
  if (query.pageSize !== undefined && query.pageSize > 0) {
    params.set('pageSize', String(query.pageSize));
  }
  return params;
}

export const searchBoardOpenings = route('jobs/search-board-openings', {
  method: 'GET',
  path: '/studio/boards/search',
  body: 'none',
  says: 'The owner searches and filters indexed openings across job boards.',
});
