import { expect, test } from 'bun:test';

import { Actors } from '@repo/identity/service/actors';
import { Cause, ConfigProvider, Effect, Exit, Layer } from 'effect';

import { owner } from '@/access';
import { identity } from '@/identity';

/**
 * The actor of a request with no headers under `env`, or the text of the
 * failed start. Access settings that a test names need no network: with no
 * token, the check fails before it reads the team's keys.
 */
async function startUnder(env: Record<string, string>) {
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

const access = {
  ACCESS_TEAM_DOMAIN: 'https://team.example.test/',
  ACCESS_AUD: 'aud-studio-test',
  ACCESS_OWNER_EMAIL: 'avery@example.test',
};

test('outside production the API defaults to the development actors', async () => {
  expect(await startUnder({})).toEqual({ userId: 'user-dev', organizationId: 'org-dev' });
});

test('a production process with no API_IDENTITY refuses to start', async () => {
  expect(await startUnder({ NODE_ENV: 'production' })).toContain('API_IDENTITY');
});

test('production may name the development actors on purpose, as a local run of the image does', async () => {
  expect(await startUnder({ NODE_ENV: 'production', API_IDENTITY: 'dev' })).toMatchObject({
    userId: 'user-dev',
  });
});

test('an unknown API_IDENTITY refuses to start, so a typo never opens production', async () => {
  expect(await startUnder({ NODE_ENV: 'production', API_IDENTITY: 'cloudfare' })).toContain(
    'Set it to `cloudflare-access` or `dev`',
  );
});

test('cloudflare-access needs its settings, and refuses a request with no token', async () => {
  expect(await startUnder({ NODE_ENV: 'production', API_IDENTITY: 'cloudflare-access' })).toContain(
    'ACCESS_',
  );
  const refused = await startUnder({
    NODE_ENV: 'production',
    API_IDENTITY: 'cloudflare-access',
    ...access,
  });
  expect(refused).toContain('no Cloudflare Access token');
  expect(refused).not.toEqual(owner);
});
