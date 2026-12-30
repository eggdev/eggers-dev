import { Schema } from 'effect';
import { Route } from 'effect/ui';

const id = { id: Schema.String };
const optionalString = Schema.optionalKey(Schema.String);

/**
 * Every route of Eggers.dev: the SSR public page at `/` and the Studio
 * screens across 5 destinations (Home, Jobs, Companies, Bank, Profile).
 * Static paths precede parameterized paths so Route.union matches unambiguously.
 */
export const WebRoute = Route.union({
  PublicPage: Route.make('/'),
  Home: Route.make('/studio'),
  Visitors: Route.make('/studio/visitors', {
    search: { filter: optionalString },
  }),
  JobAdd: Route.make('/studio/jobs/add'),
  JobApplications: Route.make('/studio/jobs/applications', {
    search: { status: optionalString },
  }),
  JobWatching: Route.make('/studio/jobs/watching'),
  Jobs: Route.make('/studio/jobs', {
    search: {
      stage: optionalString,
      order: optionalString,
      q: optionalString,
      pick: optionalString,
      place: optionalString,
      workplace: optionalString,
      posted: optionalString,
      role: optionalString,
      skill: optionalString,
      payMin: optionalString,
      payMax: optionalString,
      scoreMin: optionalString,
      scoreMax: optionalString,
    },
  }),
  Job: Route.make('/studio/jobs/:id', { params: id }),
  Companies: Route.make('/studio/companies', {
    search: {
      view: optionalString,
      watched: optionalString,
      q: optionalString,
      sector: optionalString,
      size: optionalString,
      sort: optionalString,
      dir: optionalString,
      hasOpenings: optionalString,
      keywords: optionalString,
      place: optionalString,
      workplace: optionalString,
      posted: optionalString,
      openingSort: optionalString,
      hasPay: optionalString,
      softwareOnly: optionalString,
    },
  }),
  Company: Route.make('/studio/companies/:id', {
    params: id,
    search: {
      keyword: optionalString,
      department: optionalString,
      workplace: optionalString,
      order: optionalString,
      listed: optionalString,
    },
  }),
  BankCredentials: Route.make('/studio/bank/credentials'),
  BankImport: Route.make('/studio/bank/import', { search: { role: optionalString } }),
  BankRole: Route.make('/studio/bank/role/:id', { params: id }),
  BankProject: Route.make('/studio/bank/:id', {
    params: id,
    search: { tab: optionalString },
  }),
  Bank: Route.make('/studio/bank', {
    search: { q: optionalString },
  }),
  GeneralResume: Route.make('/studio/profile/resume'),
  LinkedIn: Route.make('/studio/profile/linkedin'),
  WritingNew: Route.make('/studio/profile/writing/new'),
  WritingPost: Route.make('/studio/profile/writing/:id', { params: id }),
  Writing: Route.make('/studio/profile/writing'),
  Profile: Route.make('/studio/profile'),
  NotFound: Route.make('/*'),
});

export type WebRoute = typeof WebRoute.Type;

export type StudioDestination = 'home' | 'jobs' | 'companies' | 'bank' | 'profile';

const destinationByTag: Readonly<
  globalThis.Partial<globalThis.Record<WebRoute['_tag'], StudioDestination>>
> = {
  Jobs: 'jobs',
  Job: 'jobs',
  JobAdd: 'jobs',
  JobApplications: 'jobs',
  JobWatching: 'jobs',
  Companies: 'companies',
  Company: 'companies',
  Bank: 'bank',
  BankProject: 'bank',
  BankRole: 'bank',
  BankCredentials: 'bank',
  BankImport: 'bank',
  Profile: 'profile',
  GeneralResume: 'profile',
  LinkedIn: 'profile',
  Writing: 'profile',
  WritingNew: 'profile',
  WritingPost: 'profile',
};

export function destinationOf(route: WebRoute): StudioDestination {
  return destinationByTag[route._tag] ?? 'home';
}
