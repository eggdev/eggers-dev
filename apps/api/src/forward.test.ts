import { expect, test } from 'bun:test';

import { forwarded } from '@/forward';

const sent = (headers: Record<string, string>) =>
  forwarded(new Request('https://api.example.test/public/chat', { method: 'POST', headers }));

test("the visitor key is Cloudflare's address of the visitor, never the client's own value", () => {
  const request = sent({ 'cf-connecting-ip': '2001:db8:1:2::7', 'x-visitor-address': 'spoofed' });
  expect(request.headers.get('x-visitor-address')).toBe('2001:db8:1:2::7');
  expect(sent({ 'cf-connecting-ip': '203.0.113.7' }).headers.get('x-visitor-address')).toBe(
    '203.0.113.7',
  );
});

test('with no address from Cloudflare, a client-sent visitor key does not pass', () => {
  expect(sent({ 'x-visitor-address': 'spoofed' }).headers.has('x-visitor-address')).toBe(false);
});

test('a client may not pick the port of the container, and the rest of the request passes', () => {
  const request = sent({ 'cf-container-target-port': '22', 'content-type': 'application/json' });
  expect(request.headers.has('cf-container-target-port')).toBe(false);
  expect(request.headers.get('content-type')).toBe('application/json');
  expect(request.method).toBe('POST');
  expect(request.url).toBe('https://api.example.test/public/chat');
});
