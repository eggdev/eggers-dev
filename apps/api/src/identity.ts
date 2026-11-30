import { ActorsDev, OwnerDev } from '@repo/identity/runtime/dev.server';
import { Config, Effect, Layer } from 'effect';

import { ActorsAccess, OwnerAccess } from '@/access';

/** Each identity that the API can run with, by the value of `API_IDENTITY`. */
const identities = {
  // Each studio request must carry the owner's Cloudflare Access token. A
  // missing Access setting stops the start.
  'cloudflare-access': Layer.merge(ActorsAccess, OwnerAccess),
  // The development actors, which take the actor from the `x-dev-*` headers
  // and cookies that any client can send.
  dev: Layer.merge(ActorsDev, OwnerDev),
};

/**
 * `API_IDENTITY`. A production process, with `NODE_ENV=production` as the API
 * image sets it, must name it: with no value it refuses to start. Anywhere
 * else it defaults to `dev`.
 */
const mode = Config.String('NODE_ENV').pipe(
  Config.withDefault('development'),
  Effect.flatMap((environment) =>
    environment === 'production'
      ? Config.String('API_IDENTITY')
      : Config.String('API_IDENTITY').pipe(Config.withDefault('dev')),
  ),
);

/**
 * Who acts. The deployed image sets `API_IDENTITY=cloudflare-access`. A value
 * other than `cloudflare-access` or `dev` stops the start, so a typo never
 * opens production.
 */
export const identity = Layer.unwrap(
  mode.pipe(
    Effect.flatMap((value) =>
      value === 'cloudflare-access' || value === 'dev'
        ? Effect.succeed(identities[value])
        : Effect.die(
            new Error(`API_IDENTITY is \`${value}\`. Set it to \`cloudflare-access\` or \`dev\`.`),
          ),
    ),
  ),
);
