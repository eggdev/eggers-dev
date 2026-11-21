import { owner, profileRows, roles } from '@/lib/proposals/app-shell-data';
import type { Role } from '@/lib/proposals/app-shell-data';

/**
 * What the loader of the public page returns, and the one place that turns
 * the owner's profile into it. The loader runs on the server for each
 * request, so the page shows the profile as it is at that moment.
 */

/** The profile and the knowledge bank as the owner keeps them, private parts included. */
export type OwnerProfile = {
  readonly name: string;
  readonly first: string;
  /** Each profile field by its label, such as `Headline` or `Email`. An empty field is ''. */
  readonly fields: Readonly<Record<string, string>>;
  readonly roles: ReadonlyArray<Role>;
};

/**
 * Reads the owner's profile. In the prototype it reads the sample data. The
 * real loader replaces this one function with a read from the API.
 */
export function readProfile(): Promise<OwnerProfile> {
  return Promise.resolve({
    name: owner.name,
    first: owner.first,
    fields: Object.fromEntries(profileRows),
    roles,
  });
}

/** The contact details on the public page. A field that the owner left empty is not here. */
export type Contact = {
  readonly email?: string;
  readonly phone?: string;
  readonly place?: string;
  readonly links?: ReadonlyArray<string>;
};

/** A project that a visitor may read about: its role and its public facts. */
export type PublicProject = {
  readonly id: string;
  readonly title: string;
  readonly employer: string;
  readonly facts: ReadonlyArray<string>;
};

/** What the public page shows. Nothing in it is marked "Private". */
export type PublicPage = {
  readonly name: string;
  readonly first: string;
  readonly headline: string;
  readonly pitch: string;
  readonly contact: Contact;
  /** The questions that the page suggests, written from the visitor's side. */
  readonly questions: ReadonlyArray<string>;
  /** The public facts that the canned answers of the prototype read. */
  readonly projects: ReadonlyArray<PublicProject>;
};

/** A field of the profile, trimmed, or undefined when it is empty. */
function filled(profile: OwnerProfile, label: string): string | undefined {
  return profile.fields[label]?.trim() || undefined;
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

/** The public page of a profile. This is the one place that drops what is private. */
export function publicPageOf(profile: OwnerProfile): PublicPage {
  const { first } = profile;
  return {
    name: profile.name,
    first,
    headline: filled(profile, 'Headline') ?? '',
    pitch: filled(profile, 'Pitch') ?? '',
    contact: contactOf(profile),
    questions: [
      `What has ${first} done in payments?`,
      `How did ${first} speed up builds?`,
      `Has ${first} built apps that work offline?`,
      `How can I reach ${first}?`,
    ],
    projects: publicProjectsOf(profile),
  };
}

/** What the loader of the public page returns. */
export async function loadPublicPage(): Promise<PublicPage> {
  return publicPageOf(await readProfile());
}
