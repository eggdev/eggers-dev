import { ActorsDev, OwnerDev } from '@repo/identity/runtime/dev.server';
import { Config, Effect, Layer } from 'effect';

/**
 * Who acts. This build has only the development actors, which take the actor
 * from the `x-dev-*` headers and cookies that any client can send. So a
 * production process, with `NODE_ENV=production` as the API image sets it,
 * refuses to start: no build serves the development actors in production.
 */
export const identity = Layer.unwrap(
  Effect.flatMap(Config.String('NODE_ENV').pipe(Config.withDefault('development')), (mode) =>
    mode === 'production'
      ? Effect.die(
          new Error(
            'The API has no production identity: the development actors trust any client. Start it with NODE_ENV set to anything but production.',
          ),
        )
      : Effect.succeed(Layer.merge(ActorsDev, OwnerDev)),
  ),
);
