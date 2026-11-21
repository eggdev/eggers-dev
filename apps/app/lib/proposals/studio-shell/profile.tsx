import { Button } from '@repo/design-system/ui/button';
import { Icon } from '@repo/design-system/ui/icon';
import { List, ListItem } from '@repo/design-system/ui/list';
import { Text } from '@repo/design-system/ui/text';
import { Link } from 'one';
import { View } from 'react-native';

import { profileRows } from '@/lib/proposals/app-shell-data';
import { AgentFooter } from '@/lib/proposals/studio-shell/agent-footer';
import { detailColumn } from '@/lib/proposals/studio-shell/job';
import { SectionTitle } from '@/lib/proposals/studio-shell/parts';
import { PlaceScreen } from '@/lib/proposals/studio-shell/place-screen';
import { paths } from '@/lib/proposals/studio-shell/studio';

const groups = [
  { title: 'Who you are', fields: ['Name', 'Headline'] },
  { title: 'Contact details', fields: ['Email', 'Phone', 'Place', 'Links'] },
  { title: 'In your words', fields: ['Pitch', 'Voice'] },
] as const;

const valueOf = (label: string) => profileRows.find(([name]) => name === label)?.[1] ?? '';

/**
 * The profile. It is always public, so the screen says so, and an empty
 * field says that it stays off the public page.
 */
export function ProfileScreen() {
  return (
    <PlaceScreen
      title="Profile"
      scrollKey="profile"
      contentClassName={detailColumn}
      action={
        <Link href={paths.publicPage} asChild>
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
        Everything here is on your public page. Leave a contact field empty to keep it off.
      </Text>
      {groups.map((group) => (
        <View key={group.title} className="gap-3">
          <SectionTitle>{group.title}</SectionTitle>
          <List aria-label={group.title}>
            {group.fields.map((label) => {
              const value = valueOf(label);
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
