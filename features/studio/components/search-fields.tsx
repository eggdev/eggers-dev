import { ProfileField } from '@features/studio/components/profile-fields';
import type { ProfileEdit } from '@features/studio/components/profile-fields';
import { Picture } from '@repo/design-system/ui/picture';
import { Switch } from '@repo/design-system/ui/switch';
import { Text } from '@repo/design-system/ui/text';
import { previewImageAddress } from '@repo/profile/contract/checks';
import { searchSettingsOf } from '@repo/profile/contract/profile';
import type { Profile } from '@repo/profile/contract/profile';
import {
  clipped,
  descriptionLength,
  fallbackDescription,
  fallbackTitle,
  oneLine,
  titleLength,
} from '@repo/profile/contract/search';
import { useState, useSyncExternalStore } from 'react';
import { View } from 'react-native';

/**
 * The "Search and sharing" group of the profile form: what search engines and
 * link previews show. Each field is optional. An empty title or description
 * leaves the public page to build its own, which the placeholder shows. A
 * preview under the fields follows each key, from the same rules as the head
 * of the public page.
 */

/** What the owner sees of each search field: the typed text, or the profile. */
type Shown = {
  readonly searchTitle: string;
  readonly searchDescription: string;
  readonly previewImage: string;
};

/** Wakes a listener when the browser moves to another address. A device has no address. */
function watchAddress(listener: () => void) {
  globalThis.addEventListener?.('popstate', listener);
  return () => globalThis.removeEventListener?.('popstate', listener);
}

const readHost = () => globalThis.location?.host ?? '';
const noHost = () => '';

/**
 * The host of the public page, as a visitor sees it: the host of the studio,
 * which serves both. The server render and a device have none, so the
 * preview names the page in words.
 */
function useHost(): string {
  return useSyncExternalStore(watchAddress, readHost, noHost) || 'Your public page';
}

/** A quiet count under a field: how much of the text a search result shows. */
function countNote(text: string, about: number, kind: string, empty: string): string {
  const { length } = oneLine(text);
  if (length === 0) {
    return empty;
  }
  return length > about
    ? `${length} characters. Search results may cut a ${kind} longer than about ${about}.`
    : `${length} of about ${about} characters`;
}

/**
 * The small image under the address field, in a fixed 1200 by 630 box, so
 * the form does not move when it loads. A failed load says so in words.
 */
function Thumbnail({ address }: { readonly address: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const broken = failed === address;
  return (
    <View className="gap-1.5">
      <View className="aspect-40/21 w-48 overflow-hidden rounded-control border border-line bg-bg">
        {broken ? null : (
          <Picture src={address} alt="Preview image" onError={() => setFailed(address)} />
        )}
      </View>
      {broken ? (
        <Text variant="caption" tone="muted" className="text-pretty">
          This image did not load. Check that the address opens the image itself.
        </Text>
      ) : null}
    </View>
  );
}

/** A small heading over each preview. */
function PreviewLabel({ children }: { readonly children: string }) {
  return (
    <Text variant="caption" tone="muted" role="heading" aria-level={3} className="font-medium">
      {children}
    </Text>
  );
}

/**
 * How the page may look as a search result and as a shared link, in the
 * app's own style. It uses the same fallbacks as the head of the public page.
 */
function SearchPreview({ profile, shown }: { readonly profile: Profile; readonly shown: Shown }) {
  const host = useHost();
  const title = oneLine(shown.searchTitle) || fallbackTitle(profile) || 'Your name';
  const description = oneLine(shown.searchDescription) || fallbackDescription(profile);
  const image = previewImageAddress(shown.previewImage);
  return (
    <View className="gap-4">
      <View className="gap-2">
        <PreviewLabel>Search result</PreviewLabel>
        <View className="gap-1 rounded-surface border border-line bg-surface p-4">
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {host}
          </Text>
          <Text variant="body" className="font-medium text-pretty">
            {clipped(title, titleLength)}
          </Text>
          {description ? (
            <Text variant="caption" tone="muted" className="text-pretty">
              {clipped(description, descriptionLength)}
            </Text>
          ) : null}
          {searchSettingsOf(profile).showInSearch ? null : (
            <Text variant="caption" tone="subtle" className="mt-2 text-pretty">
              Search engines are asked not to list this page.
            </Text>
          )}
        </View>
      </View>
      {image ? (
        <View className="gap-2">
          <PreviewLabel>Shared link</PreviewLabel>
          <View className="w-full max-w-sm overflow-hidden rounded-surface border border-line bg-surface">
            <View className="aspect-40/21 w-full border-b border-line bg-bg">
              <Picture src={image} alt="" />
            </View>
            <View className="gap-0.5 p-3">
              <Text variant="caption" tone="muted" numberOfLines={1}>
                {host}
              </Text>
              <Text variant="label" numberOfLines={2}>
                {title}
              </Text>
              {description ? (
                <Text variant="caption" tone="muted" numberOfLines={2}>
                  {description}
                </Text>
              ) : null}
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** The fields of the group, the switch and the preview. */
export function SearchFields({
  profile,
  save,
}: {
  readonly profile: Profile;
  readonly save: (edit: ProfileEdit) => void;
}) {
  // The text that the owner is typing in each field, until the field shows the profile again.
  const [typed, setTyped] = useState<Partial<Record<keyof Shown, string | undefined>>>({});
  const follow = (field: keyof Shown) => (text: string | null) => {
    setTyped((current) => ({ ...current, [field]: text ?? undefined }));
  };
  const saved = searchSettingsOf(profile);
  const shown: Shown = {
    searchTitle: typed.searchTitle ?? saved.searchTitle,
    searchDescription: typed.searchDescription ?? saved.searchDescription,
    previewImage: typed.previewImage ?? saved.previewImage,
  };
  const thumbnail = previewImageAddress(shown.previewImage);
  const titleFallback = fallbackTitle(profile);
  const descriptionFallback = fallbackDescription(profile);
  return (
    <>
      <Text variant="caption" tone="muted" className="-mt-2 text-pretty">
        What search engines and link previews show. Leave a field empty to use your profile.
      </Text>
      <ProfileField
        field="searchTitle"
        label="Search title"
        hint="The title of your page in search results and shared links."
        value={saved.searchTitle}
        save={save}
        placeholder={titleFallback || undefined}
        autoComplete="off"
        note={(text) =>
          countNote(text, titleLength, 'title', 'Empty: your name and headline are the title.')
        }
        onDraft={follow('searchTitle')}
      />
      <ProfileField
        field="searchDescription"
        label="Search description"
        hint="A sentence or two under the title in search results."
        value={saved.searchDescription}
        save={save}
        placeholder={descriptionFallback || undefined}
        autoComplete="off"
        multiline
        note={(text) =>
          countNote(
            text,
            descriptionLength,
            'description',
            'Empty: the start of your pitch is the description.',
          )
        }
        onDraft={follow('searchDescription')}
      />
      <View className="gap-3">
        <ProfileField
          field="previewImage"
          label="Preview image"
          hint="The web address of an image you host elsewhere. At least 1200 by 630 pixels works best."
          value={saved.previewImage}
          save={save}
          placeholder="https://example.com/photo.jpg"
          autoComplete="off"
          inputMode="url"
          keyboardType="url"
          textContentType="URL"
          autoCapitalize="none"
          onDraft={follow('previewImage')}
        />
        {thumbnail ? <Thumbnail address={thumbnail} /> : null}
      </View>
      <Switch
        label="Show this page in search engines"
        hint="Off asks search engines not to list your page. People with the link can still open it."
        checked={saved.showInSearch}
        onCheckedChange={(showInSearch) => save({ showInSearch })}
      />
      <SearchPreview profile={profile} shown={shown} />
    </>
  );
}
