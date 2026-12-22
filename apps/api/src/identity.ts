import * as DevServer from '@repo/identity/runtime/dev.server';
import { Config, Effect, Layer } from 'effect';

import * as Access from '@/access';

/** Each identity that the API can run with, by the value of `API_IDENTITY`. */
const identities = {
  // Each studio request must carry the owner's Cloudflare Access token, and a
  // machine's route the Access token of its one service token.
  'cloudflare-access': Layer.mergeAll(
    Access.ActorsAccess,
    Access.OwnerAccess,
    Access.ServiceTokensAccess,
  ),
  // The actor comes from `x-dev-*` headers and cookies, which any client sends.
  dev: Layer.mergeAll(DevServer.ActorsDev, DevServer.OwnerDev, DevServer.ServiceTokensDev),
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
