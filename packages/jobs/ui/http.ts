import * as Boards from '@repo/jobs/contract/board-search';
import * as Routes from '@repo/jobs/contract/query-routes';
import * as Query from '@repo/jobs/types/studio-query';
import * as Fields from '@repo/sync/contract/fields';
import * as Studio from '@repo/sync/ui/studio-http';
import { Effect, Schema } from 'effect';

function withParams(
  path: string,
  query: globalThis.Record<string, string | number | boolean | undefined>,
) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') {
      params.set(name, String(value));
    }
  }
  return params.size ? `${path}?${params}` : path;
}

function get<A, I>(path: string, schema: Schema.Codec<A, I, never, never>) {
  return Studio.StudioHttp.pipe(Effect.flatMap((http) => http.getJson(path, schema)));
}

export function queryJobs(query: Query.JobsQuery = {}) {
  return get(withParams(Routes.queryJobs.path, query), Query.jobsPage);
}

export function queryJobFacets() {
  return get(Routes.queryJobFacets.path, Query.jobsFacets);
}

export function queryJob(id: string) {
  return get(Routes.queryJob.path.replace(':id', encodeURIComponent(id)), Query.jobDetail);
}

export function queryApplications(query: Query.ApplicationsQuery = {}) {
  return get(withParams(Routes.queryApplications.path, query), Query.applicationsPage);
}

export function queryCompanies(query: Query.CompaniesQuery = {}) {
  return get(withParams(Routes.queryCompanies.path, query), Query.companiesPage);
}

export function queryCompany(id: string, query: Query.PageQuery = {}) {
  return get(
    withParams(Routes.queryCompany.path.replace(':id', encodeURIComponent(id)), query),
    Query.companyDetail,
  );
}

export const queryGeneralResume = get(Routes.queryGeneralResume.path, Query.generalResume);

export function rewriteResumeLine(id: string, index: number, expectedUpdatedAt: string) {
  return Studio.StudioHttp.pipe(
    Effect.flatMap((http) =>
      http.postJson(Routes.rewriteResumeLine.path, { id, index, expectedUpdatedAt }, Schema.String),
    ),
  );
}

const boardOpenings = Schema.declare((value): value is Boards.BoardOpeningSearchResult =>
  Fields.matches(Boards.boardOpeningSearchFields, value),
);
const boardCompanies = Schema.declare((value): value is Boards.BoardCompanySearchResult =>
  Fields.matches(Boards.boardCompanySearchFields, value),
);

export function searchBoardOpenings(query: Boards.BoardSearchQuery = {}) {
  const params = Boards.searchParamsOf({ ...query, mode: 'openings' });
  return get(`${Boards.searchBoardOpenings.path}?${params}`, boardOpenings);
}

export function queryBoardCompanyMatches(query: Boards.BoardSearchQuery = {}) {
  const params = Boards.searchParamsOf({ ...query, mode: 'companies' });
  return get(`${Boards.searchBoardOpenings.path}?${params}`, boardCompanies);
}
