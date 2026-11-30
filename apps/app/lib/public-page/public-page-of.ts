import type {
  Contact,
  PublicPage,
  PublicProject,
} from '@features/public-page/components/public-page-source';
import type { PublicBank } from '@repo/bank/contract/public';
import type { PublicProfile } from '@repo/profile/contract/checks';

/**
 * The one place that turns the owner's information into what the public page
 * shows. The loader of the public page calls it on the server for each
 * request, with the public profile that the API returned, so the page shows
 * the profile as it is at that moment.
 */

/**
 * The information that the page reads: the public profile, and the public
 * bank. The API already left out each part of the bank marked "Private".
 */
export type OwnerInformation = {
  readonly profile: PublicProfile;
  readonly bank: PublicBank;
  /** The questions that the page suggests, written from the visitor's side with the first name. */
  readonly questions: (first: string) => ReadonlyArray<string>;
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

/** Each public project of the bank, with its employer, '' for a project of no employer. */
function publicProjectsOf(bank: PublicBank): ReadonlyArray<PublicProject> {
  return [
    ...bank.roles.flatMap((role) =>
      role.projects.map((project) => ({ ...project, employer: role.employer })),
    ),
    ...bank.projects.map((project) => ({ ...project, employer: '' })),
  ];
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
    questions: owner.questions(first),
    projects: publicProjectsOf(owner.bank),
    updatedAt: owner.profile.updatedAt,
    search: {
      title: owner.profile.searchTitle,
      description: owner.profile.searchDescription,
      previewImage: owner.profile.previewImage,
      showInSearch: owner.profile.showInSearch,
    },
  };
}
