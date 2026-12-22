import * as ProfileContract from '@repo/profile/contract/profile';
import type { Profile, ProfileLink, ProfileTextField } from '@repo/profile/contract/profile';
import * as Fields from '@repo/sync/contract/fields';
import type { TypeOf } from '@repo/sync/contract/fields';

/**
 * The checks of the profile, and its public form. They are plain functions,
 * so the studio checks a value before it runs the edit, and the server runs
 * the same check before it writes. An empty field is always valid: it stays
 * off the public page.
 */

const emailShape = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
/** Digits, spaces and the marks of a phone number, with at least 7 digits. */
const phoneShape = /^\+?[\d\s().-]+$/u;
const minPhoneDigits = 7;

/**
 * The web address of a link, as the profile stores it: with `https://` in
 * front when the owner left the scheme out. Undefined when it is not a web
 * address.
 */
export function webAddress(value: string): string | undefined {
  const trimmed = value.trim();
  const withScheme = /^[a-z][a-z\d+.-]*:/iu.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (!URL.canParse(withScheme)) {
    return undefined;
  }
  const url = new URL(withScheme);
  const web = url.protocol === 'https:' || url.protocol === 'http:';
  return web && url.hostname.includes('.') && !/\s/u.test(trimmed) ? withScheme : undefined;
}

/**
 * The address of the preview image, as the profile stores it: with `https://`
 * in front when the owner left the scheme out. Undefined when it is not an
 * https web address. A link preview loads the image from a secure page, so
 * a plain `http` address does not count.
 */
export function previewImageAddress(value: string): string | undefined {
  const address = webAddress(value);
  return address?.startsWith('https://') ? address : undefined;
}

function previewImageProblem(value: string): string | undefined {
  if (previewImageAddress(value) !== undefined) {
    return undefined;
  }
  return webAddress(value) === undefined
    ? 'Enter the web address of an image, such as https://example.com/photo.jpg.'
    : 'Use an address that starts with https://.';
}

/** Why a text field does not take a value, as one sentence that says how to fix it, or undefined. */
export function fieldProblem(field: ProfileTextField, value: string): string | undefined {
  const trimmed = value.trim();
  if (trimmed === '') {
    return undefined;
  }
  if (trimmed.length > ProfileContract.profileLimits[field]) {
    return `Use at most ${ProfileContract.profileLimits[field]} characters.`;
  }
  if (field === 'previewImage') {
    return previewImageProblem(trimmed);
  }
  if (field === 'email' && !emailShape.test(trimmed)) {
    return 'Enter an email address such as name@example.com.';
  }
  if (
    field === 'phone' &&
    (!phoneShape.test(trimmed) || trimmed.replaceAll(/\D/gu, '').length < minPhoneDigits)
  ) {
    return 'Enter a phone number with at least 7 digits, such as +1 555 010 0199.';
  }
  return undefined;
}

/** Why a link cannot be saved, as one sentence, or undefined. A link with no label and no address is empty, and valid. */
export function linkProblem(link: ProfileLink): string | undefined {
  if (link.url.trim() === '') {
    return link.label.trim() === ''
      ? undefined
      : 'Add the web address of this link, such as https://example.com.';
  }
  return webAddress(link.url) === undefined
    ? 'Enter a web address such as https://example.com.'
    : undefined;
}

/** The first problem of an edit, for the server, or undefined when each value fits. */
export function editProblem(edit: Partial<Omit<Profile, 'id' | 'updatedAt'>>): string | undefined {
  const fields: ReadonlyArray<ProfileTextField> = [
    'name',
    'headline',
    'pitch',
    'howIWork',
    'voice',
    'email',
    'phone',
    'place',
    'searchTitle',
    'searchDescription',
    'previewImage',
  ];
  for (const field of fields) {
    const value = edit[field] ?? undefined;
    const problem = value === undefined ? undefined : fieldProblem(field, value);
    if (problem) {
      return problem;
    }
  }
  if (edit.links && edit.links.length > ProfileContract.profileLimits.links) {
    return `Keep at most ${ProfileContract.profileLimits.links} links.`;
  }
  return edit.links?.map(linkProblem).find(Boolean);
}

/**
 * The fields that a visitor may see of the profile, as the public route
 * sends them. The voice shapes the public chat, but the page does not show
 * it, so it is not here. An empty field is ''. `updatedAt` is the ISO time of
 * the last edit: the sitemap and the structured data of the page say it. The
 * search fields shape the head of the page, so they end up in its HTML
 * anyway. The public page checks each answer against these fields before it
 * reads it.
 */
export const publicProfileFields = {
  name: 'string',
  headline: 'string',
  pitch: 'string',
  howIWork: Fields.optional('string'),
  email: 'string',
  phone: 'string',
  place: 'string',
  links: Fields.list(Fields.shape({ label: 'string', url: 'string' })),
  searchTitle: 'string',
  searchDescription: 'string',
  previewImage: 'string',
  showInSearch: 'boolean',
  updatedAt: 'string',
} as const;
export type PublicProfile = TypeOf<typeof publicProfileFields>;

/** The web address without its scheme, as the label of a link with none. */
const bareAddress = (url: string) => url.replace(/^https?:\/\//u, '').replace(/\/$/u, '');

/**
 * The public form of a profile: the one place that picks the fields a
 * visitor may see. Each field is trimmed. A link with no valid address is
 * left out, and a link with no label shows its address. A preview image
 * that is not an https address is left out.
 */
export function publicProfileOf(profile: Profile): PublicProfile {
  const search = ProfileContract.searchSettingsOf(profile);
  const links = profile.links.flatMap((link) => {
    const url = webAddress(link.url);
    return url ? [{ label: link.label.trim() || bareAddress(url), url }] : [];
  });
  return {
    name: profile.name.trim(),
    headline: profile.headline.trim(),
    pitch: profile.pitch.trim(),
    howIWork: (profile.howIWork ?? '').trim(),
    email: fieldProblem('email', profile.email) ? '' : profile.email.trim(),
    phone: fieldProblem('phone', profile.phone) ? '' : profile.phone.trim(),
    place: profile.place.trim(),
    links,
    searchTitle: search.searchTitle.trim(),
    searchDescription: search.searchDescription.trim(),
    previewImage: previewImageAddress(search.previewImage) ?? '',
    showInSearch: search.showInSearch,
    updatedAt: profile.updatedAt,
  };
}
