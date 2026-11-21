import { AgentFooter } from '@features/studio/components/agent-footer';
import { SectionTitle, detailColumn } from '@features/studio/components/parts';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { useStudio } from '@features/studio/components/studio-source';
import type { ProfileField } from '@features/studio/components/studio-source';
import { Button } from '@repo/design-system/ui/button';
import { Icon } from '@repo/design-system/ui/icon';
import { List, ListItem } from '@repo/design-system/ui/list';
import { Text } from '@repo/design-system/ui/text';
import { View } from 'react-native';

const groups: ReadonlyArray<{ title: string; fields: ReadonlyArray<ProfileField> }> = [
  { title: 'Who you are', fields: ['Name', 'Headline'] },
  { title: 'Contact details', fields: ['Email', 'Phone', 'Place', 'Links'] },
  { title: 'In your words', fields: ['Pitch', 'Voice'] },
];

/**
 * The profile. It is always public, so the screen says so, and an empty
 * field says that it stays off the public page. With no name, the public
 * page says that it is not set up, and the screen says that too.
 */
export function ProfileScreen() {
  const { profile, owner } = useStudio();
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
      footer={<AgentFooter placeholder="Ask the studio to change your profile…" />}
    >
      <Text variant="caption" tone="muted" className="text-pretty">
        {owner
          ? 'Everything here is on your public page. Leave a contact field empty to keep it off.'
          : 'Your profile is empty, so your public page says that it is not set up. Everything you add here shows on your public page.'}
      </Text>
      {groups.map((group) => (
        <View key={group.title} className="gap-3">
          <SectionTitle>{group.title}</SectionTitle>
          <List aria-label={group.title}>
            {group.fields.map((label) => {
              const value = profile[label];
              return (
                <ListItem
                  key={label}
                  className="min-h-11 flex-col items-stretch gap-1 py-3 desktop:flex-row desktop:items-baseline desktop:gap-4"
                >
                  <Text variant="caption" tone="muted" className="desktop:w-24 desktop:shrink-0">
                    {label}
                  </Text>
                  <Text
                    variant="label"
                    tone={value ? 'default' : 'subtle'}
                    className="min-w-0 flex-1 font-normal text-pretty"
                  >
                    {value || 'Empty. It stays off your public page.'}
                  </Text>
                </ListItem>
              );
            })}
          </List>
        </View>
      ))}
    </PlaceScreen>
  );
}
