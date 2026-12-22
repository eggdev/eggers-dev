import { expect, test } from 'bun:test';

import * as Forward from '@/forward';

const request = (headers: globalThis.Record<string, string>) =>
  new Request('https://api.example.test/public/chat', { method: 'POST', headers });

/** A request through the routes of the API Worker, which vouch for `CF-Connecting-IP`. */
const routed = (headers: globalThis.Record<string, string>) =>
  Forward.forwarded(request(headers), request(headers).headers.get('cf-connecting-ip'));

test("the visitor key is Cloudflare's address of the visitor, never the client's own value", () => {
  const sent = routed({ 'cf-connecting-ip': '2001:db8:1:2::7', 'x-visitor-address': 'spoofed' });
  expect(sent.headers.get('x-visitor-address')).toBe('2001:db8:1:2::7');
  expect(routed({ 'cf-connecting-ip': '203.0.113.7' }).headers.get('x-visitor-address')).toBe(
    '203.0.113.7',
  );
});

test('with no address from Cloudflare, a client-sent visitor key does not pass', () => {
  expect(routed({ 'x-visitor-address': 'spoofed' }).headers.has('x-visitor-address')).toBe(false);
});

test('the rest of the request passes as it came', () => {
  const sent = routed({ 'content-type': 'application/json' });
  expect(sent.headers.get('content-type')).toBe('application/json');
  expect(sent.method).toBe('POST');
  expect(sent.url).toBe('https://api.example.test/public/chat');
});

test('the service binding reaches only the public routes', () => {
  expect(Forward.isPublicPath('http://api/public/profile')).toBe(true);
  expect(Forward.isPublicPath('http://api/public/chat')).toBe(true);
  expect(Forward.isPublicPath('http://api/sync')).toBe(false);
  expect(Forward.isPublicPath('http://api/studio/chat')).toBe(false);
  expect(Forward.isPublicPath('http://api/health')).toBe(false);
  expect(Forward.isPublicPath('http://api/publicity')).toBe(false);
  expect(Forward.isPublicPath('http://api/public/../studio/chat')).toBe(false);
  expect(Forward.isPublicPath('http://api/public%2F..%2Fstudio')).toBe(false);
});
