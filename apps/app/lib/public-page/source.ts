import type {
  AskPublicChat,
  PublicPage,
} from '@features/public-page/components/public-page-source';

import { publicPageOf } from '@/lib/public-page/public-page-of';

/*
 * The source of the public page. A development build reads the sample owner
 * and answers with canned replies. A production build has no source yet, so
 * the page says that it is not set up. `import.meta.env.DEV` is false in a
 * production build, so the bundler drops each sample import, and no sample
 * text ships. The profile feature replaces `readPublicPage` with a read of
 * the owner's profile.
 */

/** What the public page shows, or null while there is no profile. */
export async function readPublicPage(): Promise<PublicPage | null> {
  if (!import.meta.env.DEV) {
    return null;
  }
  const { sampleOwner } = await import('@/lib/sample/owner');
  return publicPageOf(sampleOwner);
}

/** The public chat, or null while it is not connected. */
export const askPublicChat: AskPublicChat | null = import.meta.env.DEV
  ? async (question, page) => {
      const { answerTo } = await import('@/lib/sample/answers');
      return answerTo(question, page);
    }
  : null;
