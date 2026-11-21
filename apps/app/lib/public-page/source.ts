import type {
  AskPublicChat,
  PublicPage,
} from '@features/public-page/components/public-page-source';

import { publicPageOf } from '@/lib/public-page/public-page-of';
import type { OwnerInformation } from '@/lib/public-page/public-page-of';
import { readProfile } from '@/lib/public-page/read-profile';

/*
 * The source of the public page. The profile is real in each build: the
 * loader reads it from the API for each request. The bank and the public
 * chat are not built yet, so a development build adds the sample bank, its
 * questions and canned replies, and a production build adds none and hides
 * the chat. `import.meta.env.DEV` is false in a production build, so the
 * bundler drops each sample import, and no sample text ships.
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

/** The bank and the questions beside the profile: the sample ones in a development build. */
async function bankOf(): Promise<Omit<OwnerInformation, 'profile'>> {
  if (!import.meta.env.DEV) {
    return { roles: [], questions: () => [] };
  }
  const { sampleBank } = await import('@/lib/sample/owner');
  return sampleBank;
}

/**
 * What the public page shows for one request, or null while the profile has
 * no name. It throws the 503 page when the profile cannot be read.
 */
export async function readPublicPage(request?: Request): Promise<PublicPage | null> {
  const profile = await readProfile(request);
  if (profile === 'unavailable') {
    throw unavailable();
  }
  return profile ? publicPageOf({ profile, ...(await bankOf()) }) : null;
}

/** The public chat, or null while it is not connected. */
export const askPublicChat: AskPublicChat | null = import.meta.env.DEV
  ? async (question, page) => {
      const { answerTo } = await import('@/lib/sample/answers');
      return answerTo(question, page);
    }
  : null;
