import type { Contact, PublicPage } from '@features/public-page/components/public-page-source';
import type { PublicBank } from '@repo/bank/contract/public';
import type { PublicProfile } from '@repo/profile/contract/checks';

import { questionsAbout } from '@/lib/public-page/questions';

/**
 * The one place that turns the owner's information into what the public page
 * shows. The loader of the public page calls it on the server for each
 * request, with the public profile that the API returned, so the page shows
 * the profile as it is at that moment.
 */

/**
 * The information that the page reads: the public profile, the public bank,
 * and whether the public chat answers. The API already left out each part of
 * the bank marked "Private". The page uses the bank only for the questions
 * that it suggests; the public chat reads the bank on the server of the API.
 */
export type OwnerInformation = {
  readonly profile: PublicProfile;
  readonly bank: PublicBank;
  readonly chat: boolean;
  readonly resume: boolean;
};

/** The first word of the name, as the page says it in a question. */
function firstNameOf(name: string): string {
  return name.trim().split(/\s+/u)[0] ?? '';
}

function contactOf(profile: PublicProfile): Contact {
  return {
    ...(profile.email ? { email: profile.email } : {}),
    ...(profile.phone ? { phone: profile.phone } : {}),
    ...(profile.place ? { place: profile.place } : {}),
    ...(profile.links.length > 0 ? { links: profile.links } : {}),
  };
}

/**
 * The public page, or null while the profile has no name. An empty contact
 * field is left out. What is private never reaches here: `publicBankOf` in
 * `packages/bank` drops it on the server of the API.
 */
export function publicPageOf(owner: OwnerInformation): PublicPage | null {
  const name = owner.profile.name.trim();
  if (!name) {
    return null;
  }
  const first = firstNameOf(name);
  return {
    name,
    first,
    headline: owner.profile.headline,
    pitch: owner.profile.pitch,
    contact: contactOf(owner.profile),
    questions: owner.chat ? questionsAbout(owner.bank)(first) : [],
    chat: owner.chat,
    resume: owner.resume,
    updatedAt: owner.profile.updatedAt,
    search: {
      title: owner.profile.searchTitle,
      description: owner.profile.searchDescription,
      previewImage: owner.profile.previewImage,
      showInSearch: owner.profile.showInSearch,
    },
  };
}
