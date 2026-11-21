import type {
  Contact,
  PublicPage,
  PublicProject,
} from '@features/public-page/components/public-page-source';
import type { Role } from '@features/studio/components/studio-source';
import type { PublicProfile } from '@repo/profile/contract/checks';

/**
 * The one place that turns the owner's information into what the public page
 * shows. The loader of the public page calls it on the server for each
 * request, with the public profile that the API returned, so the page shows
 * the profile as it is at that moment.
 */

/** The information that the page reads: the public profile, and the bank with its private parts. */
export type OwnerInformation = {
  readonly profile: PublicProfile;
  readonly roles: ReadonlyArray<Role>;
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

/**
 * The bank without what the owner marked "Private": a private project goes
 * whole, and a private fact of a public project goes alone.
 */
function publicProjectsOf(roles: ReadonlyArray<Role>): ReadonlyArray<PublicProject> {
  return roles.flatMap((role) =>
    role.projects
      .filter((project) => !project.private)
      .map((project) => ({
        id: project.id,
        title: project.title,
        employer: role.employer,
        facts: project.facts.filter((_, index) => !project.privateFacts?.includes(index)),
      })),
  );
}

/**
 * The public page, or null while the profile has no name. This is the one
 * place that drops what is private from the bank. An empty contact field is
 * left out.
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
    projects: publicProjectsOf(owner.roles),
    updatedAt: owner.profile.updatedAt,
    search: {
      title: owner.profile.searchTitle,
      description: owner.profile.searchDescription,
      previewImage: owner.profile.previewImage,
      showInSearch: owner.profile.showInSearch,
    },
  };
}
