import { Data } from 'effect';

/**
 * Why a service token was refused. `not-set-up`: the API names no token for
 * the scope, so the route is closed. `no-token`: the request carries no
 * Access token, or one that does not verify. `refused`: a verified token of
 * another client, or of a person. `unavailable`: the team's keys could not
 * be read, so no token could be checked.
 */
export class ServiceTokenRefused extends Data.TaggedError('ServiceTokenRefused')<{
  readonly reason: 'not-set-up' | 'no-token' | 'refused' | 'unavailable';
}> {}
