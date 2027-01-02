import { bankCountsOf } from '@repo/bank/service/bank-counts';
import { Actors } from '@repo/identity/service/actors';
import * as Applications from '@repo/jobs/contract/applications';
import * as Metadata from '@repo/jobs/contract/company-metadata';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as Routes from '@repo/jobs/contract/query-routes';
import * as Resume from '@repo/jobs/contract/resume';
import * as JobApplications from '@repo/jobs/repo/studio-jobs-applications';
import * as JobFacets from '@repo/jobs/repo/studio-jobs-facets';
import * as JobQuery from '@repo/jobs/repo/studio-jobs-query';
import { rewriteResumeLine } from '@repo/jobs/runtime/rewrite-resume-line.server';
import * as Companies from '@repo/jobs/service/query-companies.server';
import * as Studio from '@repo/jobs/service/studio-jobs';
import * as Query from '@repo/jobs/types/studio-query';
import type { RouteDeclaration } from '@repo/sync/contract/route';
import * as SyncDb from '@repo/sync/service/database';
import * as RoutesModule from '@repo/sync/service/routes';
import * as SessionEndedModule from '@repo/sync/types/session-ended';
import { Cause, Effect } from 'effect';
import { HttpServerResponse } from 'effect/http';
import type { HttpServerRequest } from 'effect/http';

const headers = { 'cache-control': 'private, no-store' };

function ownerRoute<const Name extends string, E, R>(
  route: RouteDeclaration<Name>,
  run: (
    db: SyncDb.SqlDatabase,
    organizationId: string,
    request: HttpServerRequest.HttpServerRequest,
  ) => Effect.Effect<HttpServerResponse.HttpServerResponse, E, R>,
) {
  return RoutesModule.defineRoute(route, (request) =>
    Effect.gen(function* () {
      const actors = yield* Actors;
      const actor = yield* actors
        .fromHeaders(request.headers)
        .pipe(
          Effect.catchCause((cause) =>
            Cause.squash(cause) instanceof SessionEndedModule.SessionEnded
              ? Effect.succeed(null)
              : Effect.failCause(cause),
          ),
        );
      if (!actor) {
        return HttpServerResponse.jsonUnsafe(
          { reason: 'Owner session required.' },
          { status: 401, headers },
        );
      }
      const db = yield* SyncDb.Database;
      return yield* run(db, actor.organizationId, request);
    }),
  );
}

function ownerQuery<const Name extends string, A, E>(
  route: RouteDeclaration<Name>,
  query: (db: SyncDb.SqlDatabase, organizationId: string, url: URL) => Effect.Effect<A | null, E>,
) {
  return ownerRoute(route, (db, org, request) =>
    Effect.map(query(db, org, new URL(request.url, 'http://studio.local')), (body) =>
      body === null
        ? HttpServerResponse.jsonUnsafe({ reason: 'Record not found.' }, { status: 404, headers })
        : HttpServerResponse.jsonUnsafe(body, { headers }),
    ),
  );
}

function idOf(url: URL) {
  try {
    return decodeURIComponent(url.pathname.split('/').at(-1) ?? '');
  } catch {
    // An invalid path segment cannot identify a job.
    return '';
  }
}

function booleanOf(params: URLSearchParams, field: string) {
  const value = params.get(field);
  if (value === 'true' || value === '1') {
    return true;
  }
  return value === 'false' || value === '0' ? false : undefined;
}

function pageOf(params: URLSearchParams) {
  const limit = params.get('limit');
  return { limit: limit ? Number(limit) : undefined, cursor: params.get('cursor') ?? undefined };
}

function numberOf(params: URLSearchParams, field: string, minimum: number, maximum: number) {
  const raw = params.get(field);
  if (raw === null || raw.trim() === '') {
    return;
  }
  const value = Number(raw);
  return Number.isFinite(value) ? Math.min(maximum, Math.max(minimum, value)) : undefined;
}

const jobs = ownerQuery(Routes.queryJobs, (db, org, { searchParams: params }) =>
  JobQuery.queryJobs(db, org, {
    ...pageOf(params),
    stage: Applications.stages.find(
      (stage) => stage.toLowerCase() === params.get('stage')?.toLowerCase(),
    ),
    excludeClosed: booleanOf(params, 'excludeClosed'),
    q: params.get('q') ?? undefined,
    recommendation: Jobs.recommendations.find(
      (value) => value.toLowerCase() === params.get('recommendation')?.toLowerCase(),
    ),
    companyId: params.get('companyId') ?? undefined,
    hasAlerts: booleanOf(params, 'hasAlerts'),
    sort: Query.jobSorts.find((sort) => sort === params.get('sort')),
    place: params.get('place') ?? undefined,
    workplace: Query.workplaceFilters.find((value) => value === params.get('workplace')),
    posted: Query.postedFilters.find((value) => value === params.get('posted')),
    role: params.get('role') ?? undefined,
    skill: params.get('skill') ?? undefined,
    payMin: numberOf(params, 'payMin', 0, 10_000_000),
    payMax: numberOf(params, 'payMax', 0, 10_000_000),
    scoreMin: numberOf(params, 'scoreMin', 1, 10),
    scoreMax: numberOf(params, 'scoreMax', 1, 10),
  }),
);

const jobFacets = ownerQuery(Routes.queryJobFacets, (db, org) => JobFacets.queryJobFacets(db, org));

const job = ownerQuery(Routes.queryJob, (db, org, url) => Studio.readStudioJob(db, org, idOf(url)));

const applications = ownerQuery(Routes.queryApplications, (db, org, { searchParams: params }) =>
  JobApplications.queryApplications(db, org, {
    ...pageOf(params),
    status: Query.applicationFilters.find((value) => value === params.get('status')?.toLowerCase()),
    sort: Query.jobSorts.find((value) => value === params.get('sort')),
  }),
);

const companies = ownerQuery(Routes.queryCompanies, (db, org, { searchParams: params }) => {
  const dir = params.get('dir');
  return Companies.queryCompanies(db, org, {
    ...pageOf(params),
    q: params.get('q') ?? undefined,
    watched: booleanOf(params, 'watched'),
    sector: params.get('sector') ?? undefined,
    size: Metadata.sizeBands.find((band) => band === params.get('size')),
    hasOpenings: booleanOf(params, 'hasOpenings'),
    sort: Query.companySorts.find((value) => value === params.get('sort')),
    dir: dir === 'asc' || dir === 'desc' ? dir : undefined,
  });
});

const company = ownerQuery(Routes.queryCompany, (db, org, url) =>
  Companies.queryCompany(db, org, idOf(url), pageOf(url.searchParams)),
);

const generalResume = ownerQuery(Routes.queryGeneralResume, (db, org) =>
  Effect.all({
    resume: Studio.readStudioResume(db, org, Resume.generalResumeId),
    bank: bankCountsOf(db, org),
  }),
);

export const studioQueryRoutes = [
  jobs,
  jobFacets,
  job,
  applications,
  companies,
  company,
  generalResume,
  ownerRoute(Routes.rewriteResumeLine, rewriteResumeLine),
];
