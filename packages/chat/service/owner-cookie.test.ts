import { expect, test } from 'bun:test';

import * as OwnerCookie from '@repo/chat/service/owner-cookie';
import { ConfigProvider, Effect } from 'effect';

const run = <A, E>(effect: Effect.Effect<A, E>, env: globalThis.Record<string, string> = {}) =>
  Effect.runPromise(
    effect.pipe(Effect.provide(ConfigProvider.layer(ConfigProvider.fromEnv({ env })))),
  );

test('issueOwnerCookie and verifyOwnerCookie round-trip, enforce expiry, and reject tampering', async () => {
  const secret = 'test-owner-cookie-secret';
  const nowMs = 1_800_000_000_000;

  const secureHeader = await run(OwnerCookie.issueOwnerCookie(secret, nowMs, true));
  expect(secureHeader).toMatch(
    /^eggers_owner=v1\.\d+\.[A-Za-z0-9_-]+; Path=\/; Max-Age=7776000; HttpOnly; SameSite=Lax; Secure$/u,
  );
  const insecureHeader = await run(OwnerCookie.issueOwnerCookie(secret, nowMs, false));
  expect(insecureHeader).toMatch(
    /^eggers_owner=v1\.\d+\.[A-Za-z0-9_-]+; Path=\/; Max-Age=7776000; HttpOnly; SameSite=Lax$/u,
  );

  const token = OwnerCookie.extractOwnerCookie(secureHeader.split(';')[0]);
  expect(token).toBeDefined();

  expect(await run(OwnerCookie.verifyOwnerCookie(token, secret, nowMs))).toBe(true);
  expect(
    await run(
      OwnerCookie.verifyOwnerCookie(
        token,
        secret,
        nowMs + (OwnerCookie.ownerCookieMaxAgeSeconds - 1) * 1000,
      ),
    ),
  ).toBe(true);
  expect(
    await run(
      OwnerCookie.verifyOwnerCookie(
        token,
        secret,
        nowMs + OwnerCookie.ownerCookieMaxAgeSeconds * 1000,
      ),
    ),
  ).toBe(false);

  // Wrong secret, tampered signature, tampered expiry, malformed format, or empty inputs fail.
  expect(await run(OwnerCookie.verifyOwnerCookie(token, 'other-secret', nowMs))).toBe(false);
  const [version = '', expires = '', mac = ''] = (token ?? '').split('.');
  const flippedChar = mac[0] === 'a' ? 'b' : 'a';
  const tamperedMac = `${version}.${expires}.${flippedChar}${mac.slice(1)}`;
  const tamperedExp = `${version}.${Number(expires) + 60}.${mac}`;
  expect(await run(OwnerCookie.verifyOwnerCookie(tamperedMac, secret, nowMs))).toBe(false);
  expect(await run(OwnerCookie.verifyOwnerCookie(tamperedExp, secret, nowMs))).toBe(false);
  expect(await run(OwnerCookie.verifyOwnerCookie(`v2.${expires}.${mac}`, secret, nowMs))).toBe(
    false,
  );
  expect(await run(OwnerCookie.verifyOwnerCookie('not-a-token', secret, nowMs))).toBe(false);
  expect(await run(OwnerCookie.verifyOwnerCookie(undefined, secret, nowMs))).toBe(false);
  expect(await run(OwnerCookie.verifyOwnerCookie(token, '', nowMs))).toBe(false);
});

test('extractOwnerCookie reads eggers_owner from multi-cookie headers', () => {
  expect(
    OwnerCookie.extractOwnerCookie('CF_Authorization=abc; eggers_owner=v1.123.xyz; theme=dark'),
  ).toBe('v1.123.xyz');
  expect(OwnerCookie.extractOwnerCookie('eggers_owner=v1.999.abc_1-2')).toBe('v1.999.abc_1-2');
  expect(OwnerCookie.extractOwnerCookie('other=1; eggers_owner=')).toBeUndefined();
  expect(OwnerCookie.extractOwnerCookie()).toBeUndefined();
});

test('resolveOwnerCookieSecret prefers OWNER_COOKIE_SECRET, falls back to Access secrets, or disables', async () => {
  expect(
    await run(OwnerCookie.resolveOwnerCookieSecret, {
      OWNER_COOKIE_SECRET: 'explicit-secret',
      ACCESS_AUD: 'aud-1',
      ACCESS_OWNER_EMAIL: 'owner@example.com',
    }),
  ).toBe('explicit-secret');

  const fromAccess = await run(OwnerCookie.resolveOwnerCookieSecret, {
    ACCESS_AUD: 'aud-1',
    ACCESS_OWNER_EMAIL: 'owner@example.com',
  });
  expect(fromAccess.length).toBeGreaterThan(0);

  expect(
    await run(OwnerCookie.resolveOwnerCookieSecret, {
      ACCESS_AUD: 'aud-only',
    }),
  ).toBe('');
  expect(await run(OwnerCookie.resolveOwnerCookieSecret, {})).toBe('');
});

test('isSecureCookieUrl omits Secure only on localhost and 127.0.0.1', () => {
  expect(OwnerCookie.isSecureCookieUrl('https://eggers.dev/studio/chat/spend')).toBe(true);
  expect(OwnerCookie.isSecureCookieUrl('http://studio.local/studio/query/visitors')).toBe(true);
  expect(OwnerCookie.isSecureCookieUrl('http://localhost:5173/studio/chat/spend')).toBe(false);
  expect(OwnerCookie.isSecureCookieUrl('http://127.0.0.1:8787/studio/query/visitors')).toBe(false);
});
