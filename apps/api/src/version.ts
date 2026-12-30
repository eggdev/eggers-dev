/**
 * Public build-revision metadata for `eggers-dev-api`.
 * Exposes only the non-secret Git commit SHA stamped at deploy time via `BUILD_SHA`.
 */
function normalizeRevision(raw: unknown): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  return /^[0-9a-f]{7,40}$/iu.test(trimmed) ? trimmed.toLowerCase() : 'dev';
}

export function apiVersionPayload(rawSha: unknown) {
  return {
    service: 'eggers-dev-api' as const,
    revision: normalizeRevision(rawSha),
  };
}

export function isVersionPath(pathname: string): boolean {
  return pathname === '/version' || pathname === '/public/version';
}

export function apiVersionResponse(method: string, rawSha: unknown): Response | null {
  if (method !== 'GET' && method !== 'HEAD') {
    return new Response(null, {
      status: 405,
      headers: { allow: 'GET, HEAD', 'cache-control': 'no-store' },
    });
  }
  const payload = apiVersionPayload(rawSha);
  return new Response(method === 'HEAD' ? null : JSON.stringify(payload), {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-eggers-revision': payload.revision,
    },
  });
}
