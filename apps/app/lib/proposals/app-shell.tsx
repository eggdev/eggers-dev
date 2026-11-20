import { Nav, NavItem } from '@repo/design-system/ui/nav';
import { Text } from '@repo/design-system/ui/text';
import { useParams } from 'one';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { ChatFirst, DockedChat, Sidebar, Today } from '@/lib/proposals/app-shell-directions';
import { places } from '@/lib/proposals/app-shell-parts';
import type { Place } from '@/lib/proposals/app-shell-parts';

/**
 * The prototype of the app shell proposal, docs/design/proposals/app-shell.md.
 * A bar at the top picks today or a direction, by its letter and name. The
 * address can pick one too: `?d=a` opens direction A, and `&place=jobs` opens
 * a place other than Home. Development builds only: the route
 * `app/proposals/app-shell.tsx` loads this file.
 */
const directions = [
  { id: 'today', label: 'Today', Shell: Today },
  { id: 'a', label: 'A: Sidebar', Shell: Sidebar },
  { id: 'b', label: 'B: Chat is the app', Shell: ChatFirst },
  { id: 'c', label: 'C: Top bar, docked chat', Shell: DockedChat },
] as const;

type Direction = (typeof directions)[number]['id'];

export function AppShellProposal() {
  const params = useParams<{ d?: string; place?: string }>();
  const [direction, setDirection] = useState<Direction>(
    directions.find((item) => item.id === params.d)?.id ?? 'a',
  );
  const place: Place = places.find((item) => item.id === params.place)?.id ?? 'home';
  const { Shell } = directions.find((item) => item.id === direction) ?? directions[1];
  return (
    <View className="h-dvh bg-bg">
      <View className="border-b border-line bg-surface-raised">
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View className="h-11 flex-row items-center gap-3 px-2">
            <Text variant="caption" tone="subtle" className="px-2">
              App shell proposal
            </Text>
            <Nav variant="top" aria-label="Directions">
              {directions.map((item) => (
                <NavItem
                  key={item.id}
                  label={item.label}
                  selected={item.id === direction}
                  onPress={() => setDirection(item.id)}
                />
              ))}
            </Nav>
          </View>
        </ScrollView>
      </View>
      <Shell key={direction} initialPlace={place} />
    </View>
  );
}
