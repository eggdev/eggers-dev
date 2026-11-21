import type {
  AskPublicChat,
  PublicPage,
} from '@features/public-page/components/public-page-source';

import { publicPageOf } from '@/lib/public-page/public-page-of';
import type { OwnerInformation } from '@/lib/public-page/public-page-of';
import { readBank, readProfile } from '@/lib/public-page/read-public';

/*
 * The source of the public page. The profile and the bank are real in each
 * build: the loader reads both from the API for each request. The public
 * chat is not built yet, so a development build answers with canned replies
 * from the real public bank, and a production build hides the chat. The
 * page uses the bank only for the chat, so a production build does not read
 * it, and the page data holds none of it. `import.meta.env.DEV` is false in
 * a production build, so the bundler drops each sample import, and no
 * sample text ships.
 */

/** Whether the public chat answers. Only the canned replies of a development build answer yet. */
const chatConnected = import.meta.env.DEV;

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
 * The bank and the questions beside the profile, for the chat. With no chat,
 * there are none. A bank that cannot be read leaves the chat with nothing to
 * answer from: the page still shows the profile, and the chat answers each
 * question with "I have not shared that" and the contact details.
 */
async function bankOf(request?: Request): Promise<Omit<OwnerInformation, 'profile'>> {
  if (!chatConnected) {
    return { bank: noBank, questions: () => [] };
  }
  const [read, { questionsAbout }] = await Promise.all([
    readBank(request),
    import('@/lib/sample/owner'),
  ]);
  if (read === 'unavailable') {
    console.error('The public page could not read the bank, so its chat has no facts.');
  }
  const bank = read === 'unavailable' ? noBank : read;
  return { bank, questions: questionsAbout(bank) };
}

/**
 * What the public page shows for one request, or null while the profile has
 * no name. It throws the 503 page when the profile cannot be read.
 */
export async function readPublicPage(request?: Request): Promise<PublicPage | null> {
  const [profile, bank] = await Promise.all([readProfile(request), bankOf(request)]);
  if (profile === 'unavailable') {
    throw unavailable();
  }
  return profile ? publicPageOf({ profile, ...bank }) : null;
}

/** The public chat, or null while it is not connected. */
export const askPublicChat: AskPublicChat | null = chatConnected
  ? async (question, page) => {
      const { answerTo } = await import('@/lib/sample/answers');
      return answerTo(question, page);
    }
  : null;
