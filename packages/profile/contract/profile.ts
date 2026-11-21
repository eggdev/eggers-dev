import { command } from '@repo/sync/contract/command';
import { defineContract } from '@repo/sync/contract/define';
import { organizationGroup } from '@repo/sync/contract/engine-groups';
import { list, optional, shape, text } from '@repo/sync/contract/fields';
import { record } from '@repo/sync/contract/record';
import type { RowOf } from '@repo/sync/contract/record';
import { route } from '@repo/sync/contract/route';

/**
 * The contract of the profile: who the owner is. The organization holds one
 * profile, with the ID `profileId`. The studio edits it, and the public page
 * reads it through the public route. The object pool, the server, the
 * manifest and each tool read this file.
 */

/** The ID of the one profile of an organization. */
export const profileId = 'profile';

/** The longest value of each field. The fields below, the checks and the screen read them. */
export const profileLimits = {
  name: 120,
  headline: 160,
  pitch: 2000,
  voice: 4000,
  email: 254,
  phone: 40,
  place: 120,
  linkLabel: 60,
  linkUrl: 500,
  links: 10,
} as const;

/** One link of the contact details: the text that the page shows, and the web address. */
const link = shape({
  label: text({ max: profileLimits.linkLabel }),
  url: text({ max: profileLimits.linkUrl }),
});

/** The fields of the profile, declared once: the record and the edit command use them. */
const profileFields = {
  name: text({ max: profileLimits.name }),
  headline: text({ max: profileLimits.headline }),
  pitch: text({ max: profileLimits.pitch }),
  voice: text({ max: profileLimits.voice }),
  email: text({ max: profileLimits.email }),
  phone: text({ max: profileLimits.phone }),
  place: text({ max: profileLimits.place }),
  links: list(link),
};

/**
 * The profile, as the server sends it and the object pool holds it. It is in
 * the group of the organization, so it loads when the studio connects. An
 * empty field is ''. `updatedAt` is an ISO string.
 */
export const profileRecord = record('Profile', {
  fields: { id: 'string', ...profileFields, updatedAt: 'string' },
  groups: [organizationGroup.ofScope],
});
export type Profile = RowOf<typeof profileRecord>;
export type ProfileLink = Profile['links'][number];

/** The profile with no field filled in: what an organization has before the first edit. */
export function emptyProfile(updatedAt: string): Profile {
  return {
    id: profileId,
    name: '',
    headline: '',
    pitch: '',
    voice: '',
    email: '',
    phone: '',
    place: '',
    links: [],
    updatedAt,
  };
}

/** The text fields of the profile, which the edit command may change one at a time. */
export type ProfileTextField = Exclude<keyof typeof profileFields, 'links'>;

/**
 * Changes the fields of the profile that the input names. A field left out
 * keeps its value, so two edits of two fields both stand. The change shows
 * at once, and the server confirms it later. The server refuses a value that
 * the profile does not take, such as an email with no `@`.
 */
export const editProfile = command('profile/edit', {
  input: {
    name: optional(profileFields.name),
    headline: optional(profileFields.headline),
    pitch: optional(profileFields.pitch),
    voice: optional(profileFields.voice),
    email: optional(profileFields.email),
    phone: optional(profileFields.phone),
    place: optional(profileFields.place),
    links: optional(profileFields.links),
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
  tool: 'none',
});

/**
 * The public read of the profile: the fields that a visitor may see, and
 * nothing else. The public page calls it from the server for each request.
 */
export const readPublicProfile = route('profile/read-public', {
  method: 'GET',
  path: '/public/profile',
  body: 'none',
  says: 'The server of the public page reads the public fields of the profile for each visit.',
});

export const profileContract = defineContract('profile', {
  records: [profileRecord],
  commands: [editProfile],
  loads: [],
  jobs: [],
  routes: [readPublicProfile],
});
