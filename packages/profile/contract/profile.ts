import * as Command from '@repo/sync/contract/command';
import * as Define from '@repo/sync/contract/define';
import * as EngineGroups from '@repo/sync/contract/engine-groups';
import * as Fields from '@repo/sync/contract/fields';
import * as Record from '@repo/sync/contract/record';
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
  howIWork: 220,
  voice: 4000,
  email: 254,
  phone: 40,
  place: 120,
  linkLabel: 60,
  linkUrl: 500,
  links: 10,
  searchTitle: 120,
  searchDescription: 320,
  previewImage: 500,
} as const;

/** One link of the contact details: the text that the page shows, and the web address. */
const link = Fields.shape({
  label: Fields.text({ max: profileLimits.linkLabel }),
  url: Fields.text({ max: profileLimits.linkUrl }),
});

/** The fields of the profile, declared once: the record and the edit command use them. */
const profileFields = {
  name: Fields.text({ max: profileLimits.name }),
  headline: Fields.text({ max: profileLimits.headline }),
  pitch: Fields.text({ max: profileLimits.pitch }),
  voice: Fields.text({ max: profileLimits.voice }),
  email: Fields.text({ max: profileLimits.email }),
  phone: Fields.text({ max: profileLimits.phone }),
  place: Fields.text({ max: profileLimits.place }),
  links: Fields.list(link),
};

const optionalAboutFields = {
  howIWork: Fields.optional(Fields.text({ max: profileLimits.howIWork })),
};

/** The text fields of "Search and sharing": what search engines and link previews show. */
const searchFields = {
  searchTitle: Fields.text({ max: profileLimits.searchTitle }),
  searchDescription: Fields.text({ max: profileLimits.searchDescription }),
  previewImage: Fields.text({ max: profileLimits.previewImage }),
};

/**
 * The profile, as the server sends it and the object pool holds it. It is in
 * the group of the organization, so it loads when the studio connects. An
 * empty field is ''. `updatedAt` is an ISO string.
 *
 * The last four fields say what search engines and link previews show. An
 * empty `searchTitle` or `searchDescription` leaves the page to build its
 * own from the name, the headline and the pitch. `previewImage` is the https
 * address of an image that the owner hosts elsewhere: the product stores no
 * file. `showInSearch` off asks search engines not to list the page. The
 * four are optional, so a copy saved before them still fits: the sync log
 * and each device keep such copies. `searchSettingsOf` reads them.
 */
export const profileRecord = Record.record('Profile', {
  fields: {
    id: 'string',
    ...profileFields,
    ...optionalAboutFields,
    searchTitle: Fields.optional(searchFields.searchTitle),
    searchDescription: Fields.optional(searchFields.searchDescription),
    previewImage: Fields.optional(searchFields.previewImage),
    showInSearch: 'boolean?',
    updatedAt: 'string',
  },
  groups: [EngineGroups.organizationGroup.ofScope],
});
export type Profile = RowOf<typeof profileRecord>;
export type ProfileLink = Profile['links'][number];

/** The four fields of "Search and sharing", each with a value. */
export type SearchSettings = {
  readonly searchTitle: string;
  readonly searchDescription: string;
  readonly previewImage: string;
  readonly showInSearch: boolean;
};

/**
 * The search fields of a profile. A copy from before them has none, so each
 * text is '' and the page shows in search engines.
 */
export function searchSettingsOf(profile: Profile): SearchSettings {
  return {
    searchTitle: profile.searchTitle ?? '',
    searchDescription: profile.searchDescription ?? '',
    previewImage: profile.previewImage ?? '',
    showInSearch: profile.showInSearch ?? true,
  };
}

/** The profile with no field filled in: what an organization has before the first edit. */
export function emptyProfile(updatedAt: string): Profile {
  return {
    id: profileId,
    name: '',
    headline: '',
    pitch: '',
    howIWork: '',
    voice: '',
    email: '',
    phone: '',
    place: '',
    links: [],
    searchTitle: '',
    searchDescription: '',
    previewImage: '',
    showInSearch: true,
    updatedAt,
  };
}

/** The text fields of the profile, which the edit command may change one at a time. */
export type ProfileTextField =
  | Exclude<keyof typeof profileFields, 'links'>
  | keyof typeof optionalAboutFields
  | keyof typeof searchFields;

/**
 * Changes the fields of the profile that the input names. A field left out
 * keeps its value, so two edits of two fields both stand. The change shows
 * at once, and the server confirms it later. The server refuses a value that
 * the profile does not take, such as an email with no `@`.
 */
export const editProfile = Command.command('profile/edit', {
  input: {
    name: Fields.optional(profileFields.name),
    headline: Fields.optional(profileFields.headline),
    pitch: Fields.optional(profileFields.pitch),
    ...optionalAboutFields,
    voice: Fields.optional(profileFields.voice),
    email: Fields.optional(profileFields.email),
    phone: Fields.optional(profileFields.phone),
    place: Fields.optional(profileFields.place),
    links: Fields.optional(profileFields.links),
    searchTitle: Fields.optional(searchFields.searchTitle),
    searchDescription: Fields.optional(searchFields.searchDescription),
    previewImage: Fields.optional(searchFields.previewImage),
    showInSearch: 'boolean?',
    at: 'now',
  },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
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

export const profileContract = Define.defineContract('profile', {
  records: [profileRecord],
  commands: [editProfile],
  loads: [],
  jobs: [],
  routes: [readPublicProfile],
});
