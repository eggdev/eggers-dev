import { AppBar } from '@repo/design-system/ui/app-bar';
import { Button } from '@repo/design-system/ui/button';
import { Nav, NavItem } from '@repo/design-system/ui/nav';
import { Screen } from '@repo/design-system/ui/screen';
import { Text } from '@repo/design-system/ui/text';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import {
  CannedActions,
  ChatLog,
  HomeInput,
  PlaceBody,
  labelOf,
  owner,
  places,
  useChat,
} from '@/lib/proposals/app-shell-parts';
import type { Place } from '@/lib/proposals/app-shell-parts';

type ShellProps = { readonly initialPlace: Place };

/** The links to each place, in one `Nav`. */
function PlaceLinks({
  variant,
  place,
  onOpen,
  only,
  className,
}: {
  readonly variant: 'side' | 'tab' | 'top';
  readonly place: Place;
  readonly onOpen: (place: Place) => void;
  /** The places to show. All of them, when it is left out. */
  readonly only?: ReadonlyArray<Place>;
  readonly className?: string;
}) {
  return (
    <Nav variant={variant} aria-label="Places" className={className}>
      {places
        .filter((item) => !only || only.includes(item.id))
        .map((item) => (
          <NavItem
            key={item.id}
            label={item.label}
            count={item.count}
            selected={item.id === place}
            onPress={() => onOpen(item.id)}
          />
        ))}
    </Nav>
  );
}

/** Today: the home screen of the template, under its app bar. The baseline. */
export function Today() {
  return (
    <View className="min-h-0 flex-1 bg-bg">
      <AppBar>
        <Text variant="label" className="py-3 font-semibold">
          Clutch
        </Text>
      </AppBar>
      <Screen>
        <View className="items-start gap-4 px-4">
          <View className="gap-2">
            <Text variant="heading">Clutch</Text>
            <Text tone="muted">
              Notes that work offline. Each change shows at once and reaches your other devices in
              the background.
            </Text>
          </View>
          <Button variant="primary">Open notes</Button>
        </View>
      </Screen>
    </View>
  );
}

/**
 * A: Sidebar. A column of the four places beside the content at desktop
 * width, and a tab bar at the foot of a phone screen.
 */
export function Sidebar({ initialPlace }: ShellProps) {
  const chat = useChat();
  const [place, setPlace] = useState(initialPlace);
  return (
    <View className="min-h-0 flex-1 bg-bg desktop:flex-row">
      <View className="hidden w-46 shrink-0 gap-3 p-2 desktop:flex">
        <View className="h-8 flex-row items-center px-2">
          <Text variant="label" className="font-semibold">
            {owner.name}
          </Text>
        </View>
        <PlaceLinks variant="side" place={place} onOpen={setPlace} />
      </View>
      <View
        role="main"
        className="min-h-0 flex-1 desktop:my-2 desktop:mr-2 desktop:rounded-surface desktop:border desktop:border-line desktop:bg-surface"
      >
        <View className="h-12 flex-row items-center border-b border-line px-4">
          <Text variant="label">{labelOf(place)}</Text>
        </View>
        {place === 'home' ? (
          <>
            <ScrollView
              className="flex-1"
              contentContainerClassName="mx-auto w-full max-w-xl grow justify-end px-4 py-6"
            >
              <ChatLog chat={chat} />
            </ScrollView>
            <View className="mx-auto w-full max-w-xl gap-3 px-4 pb-4">
              <CannedActions chat={chat} />
              <HomeInput chat={chat} />
            </View>
          </>
        ) : (
          <ScrollView
            className="flex-1"
            contentContainerClassName="mx-auto w-full max-w-xl px-4 py-6"
          >
            <PlaceBody place={place} />
          </ScrollView>
        )}
      </View>
      <PlaceLinks variant="tab" place={place} onOpen={setPlace} className="desktop:hidden" />
    </View>
  );
}

/**
 * B: Chat is the app. Home is the whole screen, with no menu. A short row
 * under the chat opens each other place as a full screen with a way back.
 */
export function ChatFirst({ initialPlace }: ShellProps) {
  const chat = useChat();
  const [place, setPlace] = useState(initialPlace);
  if (place !== 'home') {
    return (
      <View role="main" className="min-h-0 flex-1 bg-bg">
        <View className="mx-auto h-14 w-full max-w-xl flex-row items-center px-4">
          <Button size="small" onPress={() => setPlace('home')}>
            Back to Home
          </Button>
        </View>
        <ScrollView
          className="flex-1"
          contentContainerClassName="mx-auto w-full max-w-xl px-4 py-4"
        >
          <PlaceBody place={place} />
        </ScrollView>
      </View>
    );
  }
  return (
    <View role="main" className="mx-auto min-h-0 w-full max-w-xl flex-1 bg-bg">
      <View className="h-14 flex-row items-center px-4">
        <Text variant="label" tone="muted">
          {owner.studio}
        </Text>
      </View>
      <ScrollView className="flex-1" contentContainerClassName="grow justify-end px-4 py-4">
        <ChatLog chat={chat} />
      </ScrollView>
      <View className="gap-3 px-4 pb-2">
        <CannedActions chat={chat} />
        <HomeInput chat={chat} />
      </View>
      <PlaceLinks
        variant="top"
        place={place}
        onOpen={setPlace}
        only={['bank', 'jobs', 'profile']}
        className="justify-center px-4 pb-3"
      />
    </View>
  );
}

/**
 * C: Top bar, docked chat. A slim bar holds the four places, and the chat
 * input stays at the foot of every place.
 */
export function DockedChat({ initialPlace }: ShellProps) {
  const chat = useChat();
  const [place, setPlace] = useState(initialPlace);
  return (
    <View className="min-h-0 flex-1 bg-bg">
      <View role="banner" className="border-b border-line bg-surface">
        <View className="mx-auto h-12 w-full max-w-4xl flex-row items-center gap-3 px-2">
          <Text variant="label" className="hidden px-2 font-semibold desktop:flex">
            {owner.name}
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <PlaceLinks variant="top" place={place} onOpen={setPlace} />
          </ScrollView>
        </View>
      </View>
      <ScrollView
        role="main"
        className="flex-1"
        contentContainerClassName="mx-auto w-full max-w-4xl grow justify-end px-4 py-6"
      >
        {place === 'home' ? (
          <View className="w-full max-w-xl self-center">
            <ChatLog chat={chat} />
          </View>
        ) : (
          <View className="grow">
            <PlaceBody place={place} />
          </View>
        )}
      </ScrollView>
      <View className="border-t border-line bg-surface px-4 pt-3 pb-3">
        <View className="mx-auto w-full max-w-xl gap-3">
          {place === 'home' ? <CannedActions chat={chat} /> : null}
          <HomeInput chat={chat} />
        </View>
      </View>
    </View>
  );
}
