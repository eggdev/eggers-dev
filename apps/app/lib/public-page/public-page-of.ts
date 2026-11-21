import type {
  Contact,
  PublicPage,
  PublicProject,
} from '@features/public-page/components/public-page-source';
import type { Profile, Role } from '@features/studio/components/studio-source';

/**
 * The one place that turns the owner's profile and knowledge bank into what
 * the public page shows. The loader of the public page calls it on the server
 * for each request, so the page shows the profile as it is at that moment.
 */

/** The profile and the knowledge bank as the owner keeps them, private parts included. */
export type OwnerProfile = {
  readonly first: string;
  readonly profile: Profile;
  readonly roles: ReadonlyArray<Role>;
  /** The questions that the page suggests, written from the visitor's side. */
  readonly questions: ReadonlyArray<string>;
};

/** A field of the profile, trimmed, or undefined when it is empty. */
function filled(owner: OwnerProfile, field: keyof Profile): string | undefined {
  return owner.profile[field].trim() || undefined;
}

function contactOf(profile: OwnerProfile): Contact {
  const email = filled(profile, 'Email');
  const phone = filled(profile, 'Phone');
  const place = filled(profile, 'Place');
  const links = (filled(profile, 'Links') ?? '')
    .split(',')
    .map((link) => link.trim())
    .filter(Boolean);
  return {
    ...(email ? { email } : {}),
    ...(phone ? { phone } : {}),
    ...(place ? { place } : {}),
    ...(links.length > 0 ? { links } : {}),
  };
}

/**
 * The bank without what the owner marked "Private": a private project goes
 * whole, and a private fact of a public project goes alone.
 */
function publicProjectsOf(profile: OwnerProfile): ReadonlyArray<PublicProject> {
  return profile.roles.flatMap((role) =>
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
 * The public page of a profile, or null while the profile has no name. This
 * is the one place that drops what is private.
 */
export function publicPageOf(owner: OwnerProfile): PublicPage | null {
  const name = filled(owner, 'Name');
  if (!name) {
    return null;
  }
  return {
    name,
    first: owner.first,
    headline: filled(owner, 'Headline') ?? '',
    pitch: filled(owner, 'Pitch') ?? '',
    contact: contactOf(owner),
    questions: owner.questions,
    projects: publicProjectsOf(owner),
  };
}
