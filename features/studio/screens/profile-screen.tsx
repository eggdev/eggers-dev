import { AgentFooter } from '@features/studio/components/agent-footer';
import { SaveStatus } from '@features/studio/components/autosave';
import {
  generalResumeStatus,
  useGeneralResume,
} from '@features/studio/components/general-resume-state';
import { linkedInStatus, useLinkedIn } from '@features/studio/components/linkedin-state';
import { detailColumn } from '@features/studio/components/parts';
import { LinksField, ProfileField } from '@features/studio/components/profile-fields';
import type { ProfileEdit } from '@features/studio/components/profile-fields';
import { SearchFields } from '@features/studio/components/search-fields';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { studioPaths } from '@features/studio/gate';
import { Button } from '@repo/design-system/ui/button';
import { Icon } from '@repo/design-system/ui/icon';
import { Text } from '@repo/design-system/ui/text';
import { editProfile, emptyProfile } from '@repo/profile/contract/profile';
import { useProfile } from '@repo/profile/ui/use-profile';
import { usePendingCommand } from '@repo/sync/ui/sync-provider';
import type { ReactNode } from 'react';
import { View } from 'react-native';

/** The profile before its first edit: each field empty. Its time is never shown. */
const blank = emptyProfile('');

/** A group of the form under its heading. */
function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <View role="region" aria-label={title} className="gap-5">
      <Text
        variant="label"
        role="heading"
        aria-level={2}
        className="border-b border-line pb-2 font-semibold"
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

/**
 * The profile, as a form that the owner edits in place. It is always public,
 * so the screen says so. Each change saves on its own, first on this device
 * and then on the server, with no Save button and no publish step. The next
 * load of the public page shows it.
 */
export function ProfileScreen() {
  const generalResume = useGeneralResume();
  const linkedin = useLinkedIn();
  const stored = useProfile();
  const profile = stored ?? blank;
  const { run, pending, refused } = usePendingCommand(editProfile);
  const save = (edit: ProfileEdit) => {
    run(edit);
  };
  const { Link, PlaceScreen, publicPage } = useStudioRouter();
  return (
    <PlaceScreen
      title="Profile"
      scrollKey="profile"
      contentClassName={detailColumn}
      action={
        <Link href={publicPage}>
          <Button size="compact">
            <Text variant="caption" className="font-medium">
              View public page
            </Text>
            <Icon name="arrow-up-right" className="text-fg-muted" />
          </Button>
        </Link>
      }
      footer={<AgentFooter placeholder="Message the studio…" />}
    >
      <View className="gap-1">
        <Text variant="caption" tone="muted" className="text-pretty">
          {profile.name.trim()
            ? 'Everything here except your voice is public. Leave a field empty to keep it off.'
            : 'Your public page says that it is not set up until you add your name.'}
        </Text>
        <SaveStatus pending={pending} refused={refused?.reason} edited={stored !== undefined} />
      </View>
      <Section title="About">
        <ProfileField
          field="name"
          label="Name"
          hint="The one field your public page needs."
          value={profile.name}
          save={save}
          autoComplete="name"
          textContentType="name"
          autoCapitalize="words"
        />
        <ProfileField
          field="headline"
          label="Headline"
          hint="One line under your name, such as the kind of work you do."
          value={profile.headline}
          save={save}
          autoComplete="off"
        />
        <ProfileField
          field="pitch"
          label="Pitch"
          hint="A few sentences in your own words: who you are and what you care about."
          value={profile.pitch}
          save={save}
          autoComplete="off"
          multiline
        />
        <ProfileField
          field="howIWork"
          label="How I work"
          hint="One crisp statement of how you work (up to 220 characters). Shown word-for-word in generated resume summaries."
          value={profile.howIWork ?? ''}
          save={save}
          autoComplete="off"
          multiline
        />
        <ProfileField
          field="voice"
          label="Voice"
          hint="How the public chat should sound: your words, your tone, a few examples. Visitors do not see it on your page, but the public chat reads it, so write nothing here that you would not say in public."
          value={profile.voice}
          save={save}
          autoComplete="off"
          multiline
        />
      </Section>
      <Section title="Contact">
        <ProfileField
          field="email"
          label="Email"
          value={profile.email}
          save={save}
          placeholder="name@example.com"
          autoComplete="email"
          inputMode="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          autoCapitalize="none"
        />
        <ProfileField
          field="phone"
          label="Phone"
          value={profile.phone}
          save={save}
          autoComplete="tel"
          inputMode="tel"
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
        />
        <ProfileField
          field="place"
          label="Place"
          hint="Where you are, such as a city, and whether you work remotely."
          value={profile.place}
          save={save}
          autoComplete="off"
        />
        <LinksField value={profile.links} save={save} />
      </Section>
      <Section title="General resume">
        <Text role="status" variant="caption" tone="muted">
          {generalResumeStatus(generalResume)}
        </Text>
        <Link href={studioPaths.generalResume}>
          <Button size="small" className="self-start">
            Open general resume
          </Button>
        </Link>
      </Section>
      <Section title="LinkedIn">
        <Text role="status" variant="caption" tone="muted">
          {linkedInStatus(linkedin)}
        </Text>
        <Link href={studioPaths.linkedin}>
          <Button size="small" className="self-start">
            Open LinkedIn copy
          </Button>
        </Link>
      </Section>
      <Section title="Search and sharing">
        <SearchFields profile={profile} save={save} />
      </Section>
    </PlaceScreen>
  );
}
