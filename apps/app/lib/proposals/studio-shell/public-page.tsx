import { Text } from '@repo/design-system/ui/text';
import { View } from 'react-native';

import { profileRows } from '@/lib/proposals/app-shell-data';
import { AgentFooter } from '@/lib/proposals/studio-shell/agent-footer';
import { detailColumn } from '@/lib/proposals/studio-shell/job';
import { PlaceScreen } from '@/lib/proposals/studio-shell/place-screen';
import { paths } from '@/lib/proposals/studio-shell/studio';

const valueOf = (label: string) => profileRows.find(([name]) => name === label)?.[1] ?? '';

/**
 * A preview of the public page, as a visitor sees its top. An empty contact
 * field is left out. The page itself is another surface, outside the studio.
 */
export function PublicPageScreen() {
  const contact = ['Email', 'Phone', 'Place', 'Links'].map(valueOf).filter(Boolean);
  return (
    <PlaceScreen
      title="Public page"
      back={{ label: 'Profile', href: paths.profile }}
      scrollKey="public-page"
      contentClassName={detailColumn}
      footer={<AgentFooter placeholder="Ask about your public page…" />}
    >
      <Text variant="caption" tone="muted" className="text-pretty">
        A preview of the top of your public page. Visitors also get a chat that answers from your
        bank, without what you marked Private.
      </Text>
      <View className="gap-4 rounded-surface border border-line bg-surface-raised p-5 desktop:p-8">
        <View className="gap-1">
          <Text variant="heading" className="text-balance">
            {valueOf('Name')}
          </Text>
          <Text variant="label" tone="muted" className="font-normal text-pretty">
            {valueOf('Headline')}
          </Text>
        </View>
        <Text variant="label" className="font-normal text-pretty">
          {valueOf('Pitch')}
        </Text>
        <View role="list" className="gap-1 border-t border-line pt-4">
          {contact.map((line) => (
            <Text key={line} role="listitem" variant="caption" tone="muted">
              {line}
            </Text>
          ))}
        </View>
      </View>
    </PlaceScreen>
  );
}
