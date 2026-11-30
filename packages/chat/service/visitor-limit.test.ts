import { expect, test } from 'bun:test';

import {
  publicChatLimit,
  visitorKeyOf,
  visitorLimit,
  visitorOf,
} from '@repo/chat/service/visitor-limit';

const settings = {
  ...publicChatLimit,
  perVisitor: 2,
  visitorWindowMs: 60_000,
  overall: 3,
  overallWindowMs: 600_000,
};

test('a visitor gets the window again once the oldest question leaves it', () => {
  const limit = visitorLimit(settings);
  expect(limit.take('a', 0)).toEqual({ taken: true });
  expect(limit.take('a', 10_000)).toEqual({ taken: true });
  expect(limit.take('a', 20_000)).toEqual({
    taken: false,
    who: 'visitor',
    retryAfterSeconds: 40,
  });
  expect(limit.take('a', 60_000)).toEqual({ taken: true });
});

test('all visitors together stop at the overall window, whoever asks', () => {
  const limit = visitorLimit(settings);
  expect(limit.take('a', 0).taken).toBe(true);
  expect(limit.take('b', 1000).taken).toBe(true);
  expect(limit.take('c', 2000).taken).toBe(true);
  expect(limit.take('d', 3000)).toEqual({
    taken: false,
    who: 'all',
    retryAfterSeconds: 597,
  });
  expect(limit.take('d', 600_000).taken).toBe(true);
});

test('a full memory forgets visitors whose window passed, and refuses while none has', () => {
  const limit = visitorLimit({ ...settings, visitors: 2, overall: 100 });
  expect(limit.take('a', 0).taken).toBe(true);
  expect(limit.take('b', 0).taken).toBe(true);
  expect(limit.take('c', 1000)).toEqual({
    taken: false,
    who: 'all',
    retryAfterSeconds: 60,
  });
  expect(limit.take('c', 61_000).taken).toBe(true);
});

test('the visitor is the address that the page server names, or one shared window', () => {
  expect(visitorOf({ 'x-visitor-address': ' 203.0.113.7 ' })).toBe('203.0.113.7');
  expect(visitorOf({})).toBe('unnamed');
});

test('an IPv6 visitor is the /64 of its network, so rotating addresses inside it does not escape the limit', () => {
  expect(visitorKeyOf('2001:db8:85a3:0012:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:85a3:12::/64');
  expect(visitorKeyOf('2001:DB8:85A3:12::1')).toBe('2001:db8:85a3:12::/64');
  expect(visitorKeyOf('2001:db8::1')).toBe('2001:db8:0:0::/64');
  expect(visitorKeyOf('203.0.113.7')).toBe('203.0.113.7');
  const limit = visitorLimit({ ...settings, perVisitor: 1 });
  expect(limit.take(visitorOf({ 'x-visitor-address': '2001:db8:85a3:12::1' }), 0).taken).toBe(true);
  expect(limit.take(visitorOf({ 'x-visitor-address': '2001:db8:85a3:12::2' }), 1).taken).toBe(
    false,
  );
});
