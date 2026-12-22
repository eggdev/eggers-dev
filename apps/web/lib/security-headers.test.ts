import { expect, test } from 'bun:test';

import { readPublicPage } from '@/lib/public-page/source';
import * as Security from '@/lib/security-headers';

test('htmlSecurityHeaders sets strict script-src with exact SHA-256 hashes and no unsafe-inline/unsafe-eval', async () => {
  const html =
    '<html><head><script>console.log(1);</script><script type="application/json">{"ok":true}</script><script type="module" src="/app.js"></script></head></html>';
  const hashes = await Security.inlineScriptHashes(html);
  expect(hashes).toHaveLength(1);
  expect(hashes[0]).toBe(await Security.sha256ScriptHash('console.log(1);'));

  const headers = Security.htmlSecurityHeaders(hashes, {
    'content-type': 'text/html; charset=utf-8',
  });
  const csp = headers['content-security-policy'] ?? '';
  const scriptSrc = /script-src ([^;]+)/u.exec(csp)?.[1] ?? '';
  expect(scriptSrc).toBe(`'self' ${hashes[0]}`);
  expect(scriptSrc).not.toContain('unsafe-inline');
  expect(scriptSrc).not.toContain('unsafe-eval');
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
});

test('isKnownStudioPath matches only registered Studio routes and rejects unknown paths', () => {
  expect(Security.isKnownStudioPath('/studio')).toBe(true);
  expect(Security.isKnownStudioPath('/studio/jobs')).toBe(true);
  expect(Security.isKnownStudioPath('/studio/jobs/abc')).toBe(true);
  expect(Security.isKnownStudioPath('/studio/companies/acme')).toBe(true);
  expect(Security.isKnownStudioPath('/studio/bank/import')).toBe(true);
  expect(Security.isKnownStudioPath('/studio/profile/resume')).toBe(true);
  expect(Security.isKnownStudioPath('/studio/unknown')).toBe(false);
  expect(Security.isKnownStudioPath('/studio/jobs/a/b/c')).toBe(false);
  expect(Security.isKnownStudioPath('/missing.html')).toBe(false);
  expect(Security.isKnownStudioPath('/')).toBe(false);
});

test('readPublicPage 503 response includes baseline security headers and strict CSP', async () => {
  const result = await readPublicPage({
    API: {
      fetch: () => Promise.resolve(new Response('error', { status: 500 })),
    },
  });
  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.response.status).toBe(503);
    expect(result.response.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(result.response.headers.get('content-security-policy')).not.toContain('unsafe-eval');
    expect(result.response.headers.get('x-content-type-options')).toBe('nosniff');
    expect(result.response.headers.get('x-frame-options')).toBe('DENY');
    expect(result.response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(result.response.headers.get('x-robots-tag')).toBe('noindex');
  }
});
