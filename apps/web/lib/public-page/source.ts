import type { PublicPage } from '@features/public-page/model/public-page-source';

import { publicPageOf } from '@/lib/public-page/public-page-of';
import {
  readBank,
  readChatStatus,
  readProfile,
  readPublicResume,
} from '@/lib/public-page/read-public';
import type { ApiEnv } from '@/lib/public-page/read-public';
import * as Security from '@/lib/security-headers';

const retryAfterSeconds = 30;

function unavailableResponse(): Response {
  const html =
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><title>This page is unavailable</title></head><body style="font-family: system-ui, sans-serif; max-width: 36rem; margin: 0 auto; padding: 3rem 1rem; line-height: 1.5"><h1 style="font-size: 1.75rem">This page is unavailable for the moment</h1><p>The profile could not be read. Try again in a minute.</p></body></html>';
  return new Response(html, {
    status: 503,
    headers: Security.htmlSecurityHeaders([], {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'retry-after': String(retryAfterSeconds),
      'x-robots-tag': 'noindex',
    }),
  });
}

const noBank = { roles: [], projects: [] };

async function chatOf(env: ApiEnv, request?: Request) {
  const chat = await readChatStatus(env, request);
  if (!chat) {
    return { chat, bank: noBank };
  }
  const read = await readBank(env, request);
  if (read === 'unavailable') {
    console.error('The public page could not read the bank, so it suggests no question.');
  }
  return { chat, bank: read === 'unavailable' ? noBank : read };
}

export type PublicPageRead =
  | { readonly ok: true; readonly page: PublicPage | null }
  | { readonly ok: false; readonly response: Response };

export async function readPublicPage(env: ApiEnv, request?: Request): Promise<PublicPageRead> {
  const [profile, chat, resume] = await Promise.all([
    readProfile(env, request),
    chatOf(env, request),
    readPublicResume(env, request),
  ]);
  if (profile === 'unavailable') {
    return { ok: false, response: unavailableResponse() };
  }
  if (resume === 'unavailable') {
    console.error('The public page could not read the resume, so it shows no PDF link.');
  }
  const page = profile
    ? publicPageOf({ profile, ...chat, resume: resume !== null && resume !== 'unavailable' })
    : null;
  return { ok: true, page };
}
