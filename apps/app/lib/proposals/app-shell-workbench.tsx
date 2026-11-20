import { Nav, NavItem } from '@repo/design-system/ui/nav';
import { Text } from '@repo/design-system/ui/text';
import { useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';

import {
  ActionChips,
  StudioInput,
  Thread,
  countsOf,
  useStudio,
} from '@/lib/proposals/app-shell-chat';
import type { Studio } from '@/lib/proposals/app-shell-chat';
import { owner } from '@/lib/proposals/app-shell-data';
import type { Place } from '@/lib/proposals/app-shell-data';
import { PlaceBody, placeLabels, placeOrder } from '@/lib/proposals/app-shell-places';

/**
 * Workbench: places first. A Linear-style side column holds the four places
 * and their counts. Home is one place among four, and it holds the chat with
 * its history. On a phone the places move to a tab bar.
 */

function Places({
  variant,
  place,
  studio,
  onOpen,
  className,
}: {
  readonly variant: 'side' | 'tab';
  readonly place: Place;
  readonly studio: Studio;
  readonly onOpen: (place: Place) => void;
  readonly className?: string;
}) {
  const counts = countsOf(studio);
  return (
    <Nav variant={variant} aria-label="Places" className={className}>
      {placeOrder.map((item) => (
        <NavItem
          key={item}
          label={variant === 'tab' && item === 'bank' ? 'Bank' : placeLabels[item]}
          count={counts[item]}
          selected={item === place}
          onPress={() => onOpen(item)}
        />
      ))}
    </Nav>
  );
}

function Home({
  studio,
  onOpen,
}: {
  readonly studio: Studio;
  readonly onOpen: (place: Place) => void;
}) {
  const scroll = useRef<ScrollView>(null);
  return (
    <>
      <ScrollView
        ref={scroll}
        className="flex-1"
        contentContainerClassName="mx-auto w-full max-w-xl grow justify-end px-4 py-6"
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
      >
        <Thread studio={studio} onOpen={onOpen} withQuestion />
      </ScrollView>
      <View className="mx-auto w-full max-w-xl gap-3 px-4 pt-2 pb-4">
        <ActionChips studio={studio} />
        <StudioInput studio={studio} />
      </View>
    </>
  );
}

export function Workbench({ initialPlace }: { readonly initialPlace: Place }) {
  const studio = useStudio({ seeded: true });
  const [place, setPlace] = useState(initialPlace);
  return (
    <View className="min-h-0 flex-1 bg-bg desktop:flex-row">
      <View className="hidden w-56 shrink-0 gap-4 p-2 desktop:flex">
        <View className="h-10 justify-center px-2">
          <Text variant="label" className="font-semibold" numberOfLines={1}>
            {owner.name}
          </Text>
        </View>
        <Places variant="side" place={place} studio={studio} onOpen={setPlace} />
      </View>
      <View
        role="main"
        className="min-h-0 flex-1 desktop:my-2 desktop:mr-2 desktop:rounded-surface desktop:border desktop:border-line desktop:bg-surface"
      >
        <View className="h-12 flex-row items-center gap-2 border-b border-line px-4">
          <Text variant="label" className="font-semibold">
            {placeLabels[place]}
          </Text>
          {place === 'home' ? (
            <Text variant="caption" tone="subtle" numberOfLines={1} className="min-w-0 shrink">
              Chat with the studio
            </Text>
          ) : null}
        </View>
        {place === 'home' ? (
          <Home studio={studio} onOpen={setPlace} />
        ) : (
          <ScrollView
            className="flex-1"
            contentContainerClassName="mx-auto w-full max-w-4xl px-4 py-6"
          >
            <PlaceBody place={place} studio={studio} />
          </ScrollView>
        )}
      </View>
      <Places
        variant="tab"
        place={place}
        studio={studio}
        onOpen={setPlace}
        className="desktop:hidden"
      />
    </View>
  );
}
