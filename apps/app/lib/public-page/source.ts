import type { PublicPage } from '@features/public-page/components/public-page-source';

import { publicPageOf } from '@/lib/public-page/public-page-of';
import {
  readBank,
  readChatStatus,
  readProfile,
  readPublicResume,
} from '@/lib/public-page/read-public';

/*
 * The source of the public page. Each build reads the same things: the
 * loader reads the profile, the public bank and whether the public chat
 * answers from the API, for each request. The public chat answers on the
 * server of the API, from the public bank, through the chat route of this
 * app. With no model key the chat does not answer, and the page hides it.
 * No canned answer exists in any build.
 */

/** How long a visitor waits before trying again, when the profile cannot be read. */
const retryAfterSeconds = 30;

/**
 * The plain page of a failed read: a 503 with `Retry-After`. It holds no
 * profile, so a visitor never sees stale or invented data. A crawler reads
 * the 503 as a pause, comes back, and indexes nothing of this page. The
 * loader throws it, and the server sends it in place of the page.
 */
function unavailable(): Response {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light dark"><title>This page is unavailable</title></head><body style="font-family: system-ui, sans-serif; max-width: 36rem; margin: 0 auto; padding: 3rem 1rem; line-height: 1.5"><h1 style="font-size: 1.75rem">This page is unavailable for the moment</h1><p>The profile could not be read. Try again in a minute.</p></body></html>`;
  return new Response(html, {
    status: 503,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'retry-after': String(retryAfterSeconds),
      'x-robots-tag': 'noindex',
    },
  });
}

const noBank = { roles: [], projects: [] };

/**
 * The public bank for the questions that the page suggests, and whether the
 * chat answers. With no chat, the page reads no bank. A bank that cannot be
 * read leaves the page with no suggested question; the chat still answers
 * from the bank on the server of the API.
 */
async function chatOf(request?: Request) {
  const chat = await readChatStatus(request);
  if (!chat) {
    return { chat, bank: noBank };
  }
  const read = await readBank(request);
  if (read === 'unavailable') {
    console.error('The public page could not read the bank, so it suggests no question.');
  }
  return { chat, bank: read === 'unavailable' ? noBank : read };
}

/**
 * What the public page shows for one request, or null while the profile has
 * no name. It throws the 503 page when the profile cannot be read.
 */
export async function readPublicPage(request?: Request): Promise<PublicPage | null> {
  const [profile, chat, resume] = await Promise.all([
    readProfile(request),
    chatOf(request),
    readPublicResume(request),
  ]);
  if (profile === 'unavailable') {
    throw unavailable();
  }
  if (resume === 'unavailable') {
    console.error('The public page could not read the resume, so it shows no PDF link.');
  }
  return profile
    ? publicPageOf({ profile, ...chat, resume: resume !== null && resume !== 'unavailable' })
    : null;
}
