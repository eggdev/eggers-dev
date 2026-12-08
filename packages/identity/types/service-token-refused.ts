import { Data } from 'effect';

/**
 * Why a service token was refused. `not-set-up`: the API names no token for
 * the scope, so the route is closed. `no-token`: the request carries no
 * Access token, or one that does not verify. `refused`: a verified token of
 * another client, or of a person.
 */
export class ServiceTokenRefused extends Data.TaggedError('ServiceTokenRefused')<{
  readonly reason: 'not-set-up' | 'no-token' | 'refused';
}> {}
