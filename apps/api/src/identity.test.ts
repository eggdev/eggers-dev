import { expect, test } from 'bun:test';

import { Actors } from '@repo/identity/service/actors';
import { Cause, ConfigProvider, Effect, Exit, Layer } from 'effect';

import { identity } from '@/identity';

/** The actor of a request with no headers, under `env`, or the message of the failed start. */
async function actorUnder(env: Record<string, string>) {
  const exit = await Effect.runPromiseExit(
    Effect.gen(function* () {
      return yield* (yield* Actors).fromHeaders({});
    }).pipe(
      Effect.provide(
        identity.pipe(Layer.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env })))),
      ),
    ),
  );
  if (Exit.isSuccess(exit)) {
    return exit.value;
  }
  const failure = Cause.squash(exit.cause);
  return failure instanceof Error ? failure.message : String(failure);
}

test('outside production the API has the development actors', async () => {
  expect(await actorUnder({})).toEqual({ userId: 'user-dev', organizationId: 'org-dev' });
  expect(await actorUnder({ NODE_ENV: 'development' })).toMatchObject({ userId: 'user-dev' });
});

test('a production process refuses to start with the development actors', async () => {
  expect(await actorUnder({ NODE_ENV: 'production' })).toContain('no production identity');
});
