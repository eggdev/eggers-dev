import * as LimitsRepo from '@repo/references/repo/limits';
import type { IntroLimitWindows } from '@repo/references/repo/limits';
import type { SqlDatabase } from '@repo/sync/service/database';
import { Effect } from 'effect';

/**
 * Default rate-limit windows for public introduction requests:
 * - At most 3 requests per visitor per hour
 * - At most 30 requests across all visitors per 24 hours
 * Persisted in SQLite so Durable Object sleep never resets the limit.
 */
const defaultIntroLimit: IntroLimitWindows = {
  perVisitor: 3,
  visitorWindowMs: 60 * 60_000,
  overall: 30,
  overallWindowMs: 24 * 60 * 60_000,
};

type IntroLimitVerdict =
  | { readonly taken: true }
  | {
      readonly taken: false;
      readonly retryAfterSeconds: number;
      readonly who: 'visitor' | 'all';
    };

const secondsUntil = (oldest: number, now: number, windowMs: number) =>
  Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));

const ipv6Groups = 4;

/** Normalizes an IPv4 address or IPv6 /64 prefix into one visitor bucket key. */
function visitorKeyOf(address: string): string {
  const trimmed = address.trim().toLowerCase();
  if (!trimmed.includes(':')) {
    return trimmed;
  }
  const [head = '', tail = ''] = trimmed.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const missing = trimmed.includes('::') ? 8 - left.length - right.length : 0;
  const groups = [...left, ...globalThis.Array.from({ length: missing }, () => '0'), ...right];
  return `${groups
    .slice(0, ipv6Groups)
    .map((group) => group.replace(/^0+(?=.)/u, ''))
    .join(':')}::/64`;
}

/** Reads the Worker-vouched `x-visitor-address` header. */
export function visitorOf(
  headers: Readonly<globalThis.Record<string, string | undefined>>,
): string {
  const address = headers['x-visitor-address']?.trim();
  return address ? visitorKeyOf(address) : 'unnamed';
}

/** SHA-256 hash of a visitor key so raw IP addresses are never persisted in SQLite. */
const visitorHashOf = (visitor: string) =>
  Effect.promise(() => crypto.subtle.digest('SHA-256', new TextEncoder().encode(visitor))).pipe(
    Effect.map((digest) =>
      globalThis.Array.from(new Uint8Array(digest), (byte) =>
        byte.toString(16).padStart(2, '0'),
      ).join(''),
    ),
  );

/** Database-backed sliding-window rate limiter for introduction requests. */
export function introLimit(settings: IntroLimitWindows = defaultIntroLimit) {
  return {
    take: (db: SqlDatabase, visitor: string, now: number) =>
      Effect.gen(function* () {
        const taken = yield* LimitsRepo.takeIntroAttempt(
          db,
          yield* visitorHashOf(visitor),
          now,
          settings,
        );
        if (taken.taken) {
          return { taken: true } satisfies IntroLimitVerdict;
        }
        const windowMs = taken.who === 'all' ? settings.overallWindowMs : settings.visitorWindowMs;
        return {
          taken: false,
          who: taken.who,
          retryAfterSeconds: secondsUntil(taken.oldest, now, windowMs),
        } satisfies IntroLimitVerdict;
      }),
  };
}

export type IntroLimit = ReturnType<typeof introLimit>;
