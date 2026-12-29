import { Config, Effect, Option, Redacted } from 'effect';

/** Name of the signed HttpOnly cookie that marks the owner's browser on eggers.dev. */
const ownerCookieName = 'eggers_owner';

/** 90-day TTL in seconds so owner visits to the public page stay tagged across sessions. */
export const ownerCookieMaxAgeSeconds = 90 * 24 * 60 * 60;

const tokenVersion = 'v1';
const hmacByteLength = 32;
const textEncoder = new TextEncoder();

const ownerCookieConfig = Config.all({
  secret: Config.option(Config.Redacted('OWNER_COOKIE_SECRET')),
  accessAud: Config.option(Config.String('ACCESS_AUD')),
  accessOwnerEmail: Config.option(Config.String('ACCESS_OWNER_EMAIL')),
});

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCodePoint(byte);
  }
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function fromBase64Url(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/u.test(value) || value.length % 4 === 1) {
    return null;
  }
  const padded = value.replaceAll('-', '+').replaceAll('_', '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const binary = atob(`${padded}${'='.repeat(padLen)}`);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.codePointAt(i) ?? 0;
  }
  return out;
}

function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) {
    diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  }
  return diff === 0;
}

function signHmacSha256(secret: string, payload: string): Effect.Effect<Uint8Array> {
  return Effect.gen(function* () {
    const key = yield* Effect.promise(() =>
      crypto.subtle.importKey(
        'raw',
        textEncoder.encode(secret),
        { name: 'HMAC', hash: 'SHA-256' },
        false,
        ['sign'],
      ),
    );
    const mac = yield* Effect.promise(() =>
      crypto.subtle.sign('HMAC', key, textEncoder.encode(payload)),
    );
    return new Uint8Array(mac);
  });
}

/**
 * Resolves the HMAC secret for the signed owner cookie from Effect `Config`:
 * prefers `OWNER_COOKIE_SECRET`, falling back to `ACCESS_AUD` + `ACCESS_OWNER_EMAIL`
 * when both are set, or empty string when unconfigured.
 */
export const resolveOwnerCookieSecret: Effect.Effect<string> = ownerCookieConfig.pipe(
  Effect.map(({ secret, accessAud, accessOwnerEmail }) => {
    const explicit = Option.isSome(secret) ? Redacted.value(secret.value).trim() : '';
    if (explicit) {
      return explicit;
    }
    const aud = Option.isSome(accessAud) ? accessAud.value.trim() : '';
    const email = Option.isSome(accessOwnerEmail) ? accessOwnerEmail.value.trim() : '';
    return aud && email ? `eggers-owner:${aud}:${email}` : '';
  }),
  Effect.catchCause(() => Effect.succeed('')),
);

/** Returns a full `Set-Cookie` header value with an HMAC-SHA256 signed owner token. */
export function issueOwnerCookie(
  secret: string,
  nowMs: number,
  secure: boolean,
): Effect.Effect<string> {
  const expiresEpochSec = Math.floor(nowMs / 1000) + ownerCookieMaxAgeSeconds;
  const payload = `${tokenVersion}.${expiresEpochSec}`;
  return signHmacSha256(secret, payload).pipe(
    Effect.map((mac) => {
      const token = `${payload}.${toBase64Url(mac)}`;
      const base = `${ownerCookieName}=${token}; Path=/; Max-Age=${ownerCookieMaxAgeSeconds}; HttpOnly; SameSite=Lax`;
      return secure ? `${base}; Secure` : base;
    }),
  );
}

/** Verifies an `eggers_owner` token's signature (constant-time) and expiry. */
export function verifyOwnerCookie(
  cookieValue: string | undefined,
  secret: string,
  nowMs: number,
): Effect.Effect<boolean> {
  if (!cookieValue || !secret) {
    return Effect.succeed(false);
  }
  const parts = cookieValue.trim().split('.');
  if (parts.length !== 3) {
    return Effect.succeed(false);
  }
  const [version, expiresRaw, macRaw] = parts;
  if (version !== tokenVersion || !expiresRaw || !macRaw || !/^\d+$/u.test(expiresRaw)) {
    return Effect.succeed(false);
  }
  const expiresEpochSec = Number(expiresRaw);
  if (!Number.isSafeInteger(expiresEpochSec) || expiresEpochSec * 1000 <= nowMs) {
    return Effect.succeed(false);
  }
  const actual = fromBase64Url(macRaw);
  if (!actual || actual.length !== hmacByteLength) {
    return Effect.succeed(false);
  }
  return signHmacSha256(secret, `${version}.${expiresRaw}`).pipe(
    Effect.map((expected) => constantTimeEqual(actual, expected)),
  );
}

/** Extracts the raw `eggers_owner` value from an HTTP `Cookie` header. */
export function extractOwnerCookie(cookieHeader?: string): string | undefined {
  if (!cookieHeader) {
    return undefined;
  }
  const prefix = `${ownerCookieName}=`;
  for (const part of cookieHeader.split(';')) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      const value = trimmed.slice(prefix.length).trim();
      return value || undefined;
    }
  }
  return undefined;
}

/** Whether a request URL should receive the `Secure` cookie attribute. */
export function isSecureCookieUrl(
  url: string,
  headers?: Readonly<globalThis.Record<string, string | undefined>>,
): boolean {
  if (url.startsWith('http://localhost') || url.startsWith('http://127.0.0.1')) {
    return false;
  }
  if (url.startsWith('/')) {
    const host = headers?.['host']?.trim().toLowerCase() ?? '';
    const proto = headers?.['x-forwarded-proto']?.trim().toLowerCase() ?? '';
    if (proto !== 'https' && (host.startsWith('localhost') || host.startsWith('127.0.0.1'))) {
      return false;
    }
  }
  return true;
}
