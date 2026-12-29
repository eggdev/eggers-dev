import { expect, test } from 'bun:test';

import * as ReadPublic from '@/lib/public-page/read-public';

function captureForward(
  request: Request,
  cf?: globalThis.Record<string, unknown>,
): Promise<{ readonly response: Response; readonly forwarded: Headers | null }> {
  if (cf) {
    Object.defineProperty(request, 'cf', { value: cf, configurable: true });
  }
  let captured: Headers | null = null;
  const env: ReadPublic.ApiEnv = {
    SITE_ORIGIN: 'https://eggers.dev',
    API: {
      fetch: (_input, init) => {
        captured = new Headers(init?.headers);
        return Promise.resolve(
          new Response('{"type":"done","known":true}\n', {
            status: 200,
            headers: { 'content-type': 'application/x-ndjson; charset=utf-8' },
          }),
        );
      },
    },
  };
  return ReadPublic.forwardQuestion(env, request).then((response) => ({
    response,
    forwarded: captured,
  }));
}

test('forwardQuestion forwards eggers_owner cookie, Cloudflare cf geo/org, and sanitized referer source', async () => {
  const req = new Request('https://eggers.dev/public/chat', {
    method: 'POST',
    headers: {
      origin: 'https://eggers.dev',
      'content-type': 'application/json',
      'cf-connecting-ip': '203.0.113.55',
      cookie: 'other=1; eggers_owner=v1.1800000000.sig_abc-123; theme=light',
      referer: 'https://eggers.dev/?from=nous&extra=1',
      // Client-spoofed x-* headers on the browser request must never leak through.
      'x-owner-cookie': 'spoofed',
      'x-visitor-location': 'Mars',
      'x-visitor-org': 'Spoofed Corp',
      'x-visitor-source': 'spoofed',
    },
    body: JSON.stringify({ question: 'Hi', turns: [] }),
  });

  const { response, forwarded } = await captureForward(req, {
    city: 'San Francisco',
    region: 'CA',
    country: 'US',
    asOrganization: `  Cloudflare Inc. ${'x'.repeat(100)}`,
  });

  expect(response.status).toBe(200);
  expect(forwarded?.get('x-visitor-address')).toBe('203.0.113.55');
  expect(forwarded?.get('x-owner-cookie')).toBe('v1.1800000000.sig_abc-123');
  expect(forwarded?.get('x-visitor-location')).toBe('San Francisco, CA, US');
  expect(forwarded?.get('x-visitor-org')).toBe(`Cloudflare Inc. ${'x'.repeat(100)}`.slice(0, 80));
  expect(forwarded?.get('x-visitor-source')).toBe('nous');
});

test('forwardQuestion omits empty cf parts, falls back ref/utm_source, sanitizes source, and ignores bad referer', async () => {
  const reqRef = new Request('https://eggers.dev/public/chat', {
    method: 'POST',
    headers: {
      origin: 'https://eggers.dev',
      'content-type': 'application/json',
      referer: 'https://eggers.dev/?ref=hn_front.page-1<script>',
    },
    body: JSON.stringify({ question: 'Hi', turns: [] }),
  });
  const first = await captureForward(reqRef, { city: '', region: undefined, country: 'GB' });
  expect(first.forwarded?.get('x-visitor-location')).toBe('GB');
  expect(first.forwarded?.has('x-visitor-org')).toBe(false);
  expect(first.forwarded?.has('x-owner-cookie')).toBe(false);
  expect(first.forwarded?.get('x-visitor-source')).toBe('hn_front.page-1script');

  const reqUtm = new Request('https://eggers.dev/public/chat', {
    method: 'POST',
    headers: {
      origin: 'https://eggers.dev',
      'content-type': 'application/json',
      referer: `https://eggers.dev/?utm_source=${'a'.repeat(55)}`,
    },
    body: JSON.stringify({ question: 'Hi', turns: [] }),
  });
  const second = await captureForward(reqUtm);
  expect(second.forwarded?.get('x-visitor-source')).toBe('a'.repeat(40));

  const reqBadReferer = new Request('https://eggers.dev/public/chat', {
    method: 'POST',
    headers: {
      origin: 'https://eggers.dev',
      'content-type': 'application/json',
      referer: 'not a valid url',
      'x-owner-cookie': 'spoofed',
      'x-visitor-location': 'Spoofed',
      'x-visitor-org': 'Spoofed',
      'x-visitor-source': 'spoofed',
    },
    body: JSON.stringify({ question: 'Hi', turns: [] }),
  });
  const third = await captureForward(reqBadReferer);
  expect(third.forwarded?.has('x-owner-cookie')).toBe(false);
  expect(third.forwarded?.has('x-visitor-location')).toBe(false);
  expect(third.forwarded?.has('x-visitor-org')).toBe(false);
  expect(third.forwarded?.has('x-visitor-source')).toBe(false);
});
