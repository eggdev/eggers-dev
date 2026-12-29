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

test('external requests strip spoofed visitor context headers, while Internal preserves them', () => {
  const spoofedHeaders = {
    'cf-connecting-ip': '203.0.113.7',
    'x-owner-cookie': 'v1.9999999999.fake',
    'x-visitor-location': 'San Francisco, CA, US',
    'x-visitor-org': 'Example ISP',
    'x-visitor-source': 'nous',
  };
  const external = routed(spoofedHeaders);
  expect(external.headers.get('x-visitor-address')).toBe('203.0.113.7');
  expect(external.headers.has('x-owner-cookie')).toBe(false);
  expect(external.headers.has('x-visitor-location')).toBe(false);
  expect(external.headers.has('x-visitor-org')).toBe(false);
  expect(external.headers.has('x-visitor-source')).toBe(false);

  const internal = Forward.forwarded(
    request({ ...spoofedHeaders, 'x-visitor-address': '198.51.100.4' }),
    '198.51.100.4',
    { preserveVisitorContext: true },
  );
  expect(internal.headers.get('x-visitor-address')).toBe('198.51.100.4');
  expect(internal.headers.get('x-owner-cookie')).toBe('v1.9999999999.fake');
  expect(internal.headers.get('x-visitor-location')).toBe('San Francisco, CA, US');
  expect(internal.headers.get('x-visitor-org')).toBe('Example ISP');
  expect(internal.headers.get('x-visitor-source')).toBe('nous');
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
