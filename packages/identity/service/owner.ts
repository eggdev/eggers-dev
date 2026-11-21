import type { RequestHeaders } from '@repo/identity/service/actors';
import { Context } from 'effect';
import type { Effect } from 'effect';

/**
 * Finds the organization of the owner for a request that has no actor, such
 * as a visitor's load of the public page. The product has one owner, so a
 * live Layer names one fixed organization. The development Layer reads the
 * same headers and cookies as the development `Actors`, so a journey that
 * gives its browser an organization of its own reads that organization.
 */
export class Owner extends Context.Service<
  Owner,
  { readonly organizationOf: (headers: RequestHeaders) => Effect.Effect<string> }
>()('identity/Owner') {}
