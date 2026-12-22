import * as Routes from '@repo/application/ui/routes';
import { Option } from 'effect';

const scriptTagPattern = /<script\b([^>]*)>([\s\S]*?)<\/script>/giu;
const srcAttrPattern = /\bsrc\s*=/iu;
const typeAttrPattern = /\btype\s*=\s*["']?([^"'\s>]+)/iu;

const toBase64 = (bytes: Uint8Array): string => {
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCodePoint(byte);
  }
  return btoa(binary);
};

/** Computes the CSP `'sha256-...'` source expression for one inline script body. */
export async function sha256ScriptHash(scriptBody: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(scriptBody),
  );
  return `'sha256-${toBase64(new Uint8Array(digest))}'`;
}

/** Collects CSP SHA-256 hashes for every executable inline `<script>` block in HTML. */
export async function inlineScriptHashes(html: string): Promise<ReadonlyArray<string>> {
  const hashes = new Set<string>();
  for (const match of html.matchAll(scriptTagPattern)) {
    const attrs = match[1] ?? '';
    const body = match[2] ?? '';
    if (srcAttrPattern.test(attrs) || body.length === 0) {
      continue;
    }
    const type = typeAttrPattern.exec(attrs)?.[1]?.toLowerCase() ?? '';
    if (type === 'application/json' || type === 'application/ld+json') {
      continue;
    }
    hashes.add(await sha256ScriptHash(body));
  }
  return [...hashes];
}

/** Strict Content-Security-Policy and baseline security headers for first-party HTML responses. */
export function htmlSecurityHeaders(
  scriptHashes: ReadonlyArray<string>,
  extra: Readonly<globalThis.Record<string, string>> = {},
): globalThis.Record<string, string> {
  const scriptSrc = ["'self'", ...scriptHashes].join(' ');
  const csp = [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https:",
    "font-src 'self'",
    "connect-src 'self' ws: wss:",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
  ].join('; ');
  return {
    'content-security-policy': csp,
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-frame-options': 'DENY',
    ...extra,
  };
}

/** True only for registered Studio paths matched by `WebRoute` (excludes `/` and `/*`). */
export function isKnownStudioPath(pathname: string): boolean {
  const parsed = Routes.WebRoute.parse(pathname);
  return (
    Option.isSome(parsed) && parsed.value._tag !== 'PublicPage' && parsed.value._tag !== 'NotFound'
  );
}
