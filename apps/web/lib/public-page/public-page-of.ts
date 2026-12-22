import type { Contact, PublicPage } from '@features/public-page/model/public-page-source';
import type { PublicBank } from '@repo/bank/contract/public';
import type { PublicProfile } from '@repo/profile/contract/checks';

import { questionsAbout } from '@/lib/public-page/questions';

export type OwnerInformation = {
  readonly profile: PublicProfile;
  readonly bank: PublicBank;
  readonly chat: boolean;
  readonly resume: boolean;
};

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
