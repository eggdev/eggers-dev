import { takeQuestion } from '@repo/chat/repo/questions';
import type { Windows } from '@repo/chat/repo/questions';
import type { SqlDatabase } from '@repo/sync/service/database';
import { Effect } from 'effect';

/**
 * How many questions the public chat takes. Each answer costs a model call,
 * and anyone may ask, so two windows bound it: one for each visitor, and one
 * for all visitors together, which bounds the cost of the model. The
 * `chat_questions` table holds the windows, since the Durable Object forgets
 * its memory each time it sleeps.
 */
export type LimitSettings = Windows;

/**
 * The most questions that go to the model on one UTC day, from all
 * visitors. The `chat_days` table keeps the count.
 */
export const dailyQuestions = 300;

export const publicChatLimit: LimitSettings = {
  perVisitor: 10,
  visitorWindowMs: 10 * 60_000,
  overall: 120,
  overallWindowMs: 60 * 60_000,
};

/** The verdict on one question: taken, or refused with the seconds until the next one may come. */
export type Verdict =
  | { readonly taken: true }
  | {
      readonly taken: false;
      readonly retryAfterSeconds: number;
      readonly who: 'visitor' | 'all';
    };

const secondsUntil = (oldest: number, now: number, windowMs: number) =>
  Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));

/**
 * The name of a visitor in the table: the SHA-256 of its key, so the table
 * holds no address.
 */
export const visitorHashOf = (visitor: string) =>
  Effect.promise(() => crypto.subtle.digest('SHA-256', new TextEncoder().encode(visitor))).pipe(
    Effect.map((digest) =>
      globalThis.Array.from(new Uint8Array(digest), (byte) =>
        byte.toString(16).padStart(2, '0'),
      ).join(''),
    ),
  );

/** A sliding window of questions, for each visitor and for all of them, in the database. */
export function visitorLimit(settings: LimitSettings = publicChatLimit) {
  return {
    /** Takes one question of `visitor` at `now`, or refuses it. */
    take: (db: SqlDatabase, visitor: string, now: number) =>
      Effect.gen(function* () {
        const taken = yield* takeQuestion(db, yield* visitorHashOf(visitor), now, settings);
        if (taken.taken) {
          return { taken: true } satisfies Verdict;
        }
        const windowMs = taken.who === 'all' ? settings.overallWindowMs : settings.visitorWindowMs;
        return {
          taken: false,
          who: taken.who,
          retryAfterSeconds: secondsUntil(taken.oldest, now, windowMs),
        } satisfies Verdict;
      }),
  };
}

export type VisitorLimit = ReturnType<typeof visitorLimit>;

/** How many leading groups of an IPv6 address name one visitor: the /64 of one network. */
const ipv6Groups = 4;

/**
 * An address as the key of one visitor. An IPv4 address is itself. An IPv6
 * address is its /64, since one network hands its devices many addresses
 * inside it, and a visitor could rotate them to escape the limit.
 */
export function visitorKeyOf(address: string): string {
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

/**
 * The visitor of a request. The worker in front of the API sets
 * `x-visitor-address` from the address that Cloudflare gives, over any value
 * that a caller sent. A request with none shares one window with every other
 * such request.
 */
export function visitorOf(
  headers: Readonly<globalThis.Record<string, string | undefined>>,
): string {
  const address = headers['x-visitor-address']?.trim();
  return address ? visitorKeyOf(address) : 'unnamed';
}
