import { expect, test } from 'bun:test';

import { originOf } from '@/lib/public-page/site-origin';

const request = (url: string, headers: Record<string, string> = {}) =>
  new Request(url, { headers });

test('the origin is the address that the visitor used, as the proxy forwards it', () => {
  expect(
    originOf(
      request('http://127.0.0.1:8080/', {
        host: '127.0.0.1:8080',
        'x-forwarded-host': 'Robin.Example.com',
        'x-forwarded-proto': 'https',
      }),
    ),
  ).toBe('https://robin.example.com');
  expect(originOf(request('http://app.test/', { 'x-forwarded-proto': 'https, http' }))).toBe(
    'https://app.test',
  );
});

test('with no forwarded headers the origin comes from the request', () => {
  expect(originOf(request('http://app.test:1355/robots.txt'))).toBe('http://app.test:1355');
});

test('a forwarded value that is not a host or a scheme is ignored', () => {
  expect(
    originOf(
      request('https://app.test/', {
        'x-forwarded-host': 'evil.test/"><script>',
        'x-forwarded-proto': 'javascript',
      }),
    ),
  ).toBe('https://app.test');
});

test('SITE_ORIGIN wins over the request, and a wrong value fails loudly', () => {
  const visit = request('http://127.0.0.1/', { 'x-forwarded-host': 'other.test' });
  expect(originOf(visit, 'https://robin.example.com/any/path')).toBe('https://robin.example.com');
  expect(originOf(undefined, 'https://robin.example.com')).toBe('https://robin.example.com');
  expect(() => originOf(visit, 'robin.example.com')).toThrow('SITE_ORIGIN');
  expect(originOf()).toBe(null);
});
