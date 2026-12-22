import { expect, test } from 'bun:test';

import { Actors } from '@repo/identity/service/actors';
import { Cause, ConfigProvider, Effect, Exit, Layer } from 'effect';

import { identity } from '@/identity';

/**
 * The actor of a request with no headers under `env`, or the text of the
 * failed start. Access settings that a test names need no network: with no
 * token, the check fails before it reads the team's keys.
 */
async function startUnder(env: globalThis.Record<string, string>) {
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

const production = { NODE_ENV: 'production' };
const access = {
  ACCESS_TEAM_DOMAIN: 'https://team.example.test/',
  ACCESS_AUD: 'aud-studio-test',
  ACCESS_OWNER_EMAIL: 'avery@example.test',
};

test('outside production the API defaults to the development actors, and production must name them', async () => {
  expect(await startUnder({})).toEqual({ userId: 'user-dev', organizationId: 'org-dev' });
  expect(await startUnder(production)).toContain('API_IDENTITY');
  expect(await startUnder({ ...production, API_IDENTITY: 'dev' })).toMatchObject({
    userId: 'user-dev',
  });
});

test('an unknown API_IDENTITY refuses to start, so a typo never opens production', async () => {
  expect(await startUnder({ ...production, API_IDENTITY: 'cloudfare' })).toContain(
    'Set it to `cloudflare-access` or `dev`',
  );
});

test('cloudflare-access needs its settings, and refuses a request with no token', async () => {
  const mode = { ...production, API_IDENTITY: 'cloudflare-access' };
  expect(await startUnder(mode)).toContain('ACCESS_');
  expect(await startUnder({ ...mode, ...access })).toContain('no Cloudflare Access token');
});
