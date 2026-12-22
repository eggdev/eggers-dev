import { expect, test } from 'bun:test';

import * as ServerServer from '@repo/chat/runtime/server.server';
import * as VisitorLimit from '@repo/chat/service/visitor-limit';
import type { Verdict } from '@repo/chat/service/visitor-limit';
import * as Database2 from '@repo/sync/service/database';
import * as Database3 from '@repo/sync/testing/database';
import { Effect } from 'effect';

const settings = {
  ...VisitorLimit.publicChatLimit,
  perVisitor: 2,
  visitorWindowMs: 60_000,
  overall: 3,
  overallWindowMs: 600_000,
};

/** Each verdict of `asks`, one `[visitor, time]` after the other, on one fresh database. */
const verdicts = (asks: ReadonlyArray<readonly [string, number]>, limits = settings) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      const results: Verdict[] = [];
      for (const [visitor, now] of asks) {
        // A new limit for each question, as after each sleep of the object: only the table remembers.
        results.push(yield* VisitorLimit.visitorLimit(limits).take(db, visitor, now));
      }
      const rows = yield* db.unsafe<{ readonly visitor: string; readonly at: number }>(
        'SELECT visitor, at FROM chat_questions',
      );
      return { results, rows };
    }).pipe(Effect.provide(Database3.DatabaseTest(ServerServer.migrateChat))),
  );

test('a visitor gets the window again once the oldest question leaves it', async () => {
  const { results } = await verdicts([
    ['a', 0],
    ['a', 10_000],
    ['a', 20_000],
    ['a', 60_000],
  ]);
  expect(results).toEqual([
    { taken: true },
    { taken: true },
    { taken: false, who: 'visitor', retryAfterSeconds: 40 },
    { taken: true },
  ]);
});

test('all visitors together stop at the overall window, whoever asks', async () => {
  const { results } = await verdicts([
    ['a', 0],
    ['b', 1000],
    ['c', 2000],
    ['d', 3000],
    ['d', 600_000],
  ]);
  expect(results).toEqual([
    { taken: true },
    { taken: true },
    { taken: true },
    { taken: false, who: 'all', retryAfterSeconds: 597 },
    { taken: true },
  ]);
});

test('the table holds no address, no refused question, and nothing older than the longest window', async () => {
  const { rows } = await verdicts([
    ['203.0.113.7', 0],
    ['203.0.113.7', 1000],
    ['203.0.113.7', 2000],
    ['198.51.100.4', 700_000],
  ]);
  // The first two left with the window; the refused third never came in.
  expect(rows.map((row) => row.at)).toEqual([700_000]);
  expect(rows[0]?.visitor).toMatch(/^[0-9a-f]{64}$/u);
});

test('the visitor is the address that the page server names, or one shared window', () => {
  expect(VisitorLimit.visitorOf({ 'x-visitor-address': ' 203.0.113.7 ' })).toBe('203.0.113.7');
  expect(VisitorLimit.visitorOf({})).toBe('unnamed');
});

test('an IPv6 visitor is the /64 of its network, so rotating addresses inside it does not escape the limit', async () => {
  expect(VisitorLimit.visitorKeyOf('2001:db8:85a3:0012:aaaa:bbbb:cccc:dddd')).toBe(
    '2001:db8:85a3:12::/64',
  );
  expect(VisitorLimit.visitorKeyOf('2001:DB8:85A3:12::1')).toBe('2001:db8:85a3:12::/64');
  expect(VisitorLimit.visitorKeyOf('2001:db8::1')).toBe('2001:db8:0:0::/64');
  expect(VisitorLimit.visitorKeyOf('203.0.113.7')).toBe('203.0.113.7');
  const { results } = await verdicts(
    [
      [VisitorLimit.visitorOf({ 'x-visitor-address': '2001:db8:85a3:12::1' }), 0],
      [VisitorLimit.visitorOf({ 'x-visitor-address': '2001:db8:85a3:12::2' }), 1],
    ],
    { ...settings, perVisitor: 1 },
  );
  expect(results.map((verdict) => verdict.taken)).toEqual([true, false]);
});
