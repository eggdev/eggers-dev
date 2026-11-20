import { Button } from '@repo/design-system/ui/button';
import { Text } from '@repo/design-system/ui/text';
import { useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';

import {
  Question,
  StudioInput,
  Thread,
  cannedActions,
  countsOf,
  useStudio,
} from '@/lib/proposals/app-shell-chat';
import type { Studio } from '@/lib/proposals/app-shell-chat';
import { owner } from '@/lib/proposals/app-shell-data';
import type { Place } from '@/lib/proposals/app-shell-data';
import { PlaceBody, placeLabels } from '@/lib/proposals/app-shell-places';

/**
 * Front door: a launcher, empty first. Home is one calm screen with a large
 * input and the canned actions as real choices. No history shows until the
 * owner talks. The other places open from the launcher, by a button or a
 * typed word, and each one fills the screen with a way back.
 */

const commands: Record<string, Exclude<Place, 'home'>> = {
  bank: 'bank',
  'knowledge bank': 'bank',
  facts: 'bank',
  jobs: 'jobs',
  profile: 'profile',
};

/** The place that a typed line names, such as "jobs" or "go to profile". */
function commandOf(text: string) {
  const word = text
    .toLowerCase()
    .replace(/^\/|^go to /u, '')
    .trim();
  return commands[word];
}

const others: ReadonlyArray<Exclude<Place, 'home'>> = ['bank', 'jobs', 'profile'];

function Launcher({
  studio,
  onTalk,
  onOpen,
}: {
  readonly studio: Studio;
  readonly onTalk: (withQuestion?: boolean) => void;
  readonly onOpen: (place: Place) => boolean;
}) {
  const counts = countsOf(studio);
  return (
    <ScrollView className="flex-1" contentContainerClassName="grow justify-center px-4 py-12">
      <View role="main" className="mx-auto w-full max-w-xl gap-8">
        <View className="gap-2">
          <Text variant="heading">What are we adding today, {owner.first}?</Text>
          <Text variant="label" tone="muted" className="font-normal">
            Tell the studio about your work in your own words, or pick a task.
          </Text>
        </View>
        <StudioInput
          studio={studio}
          className="py-2 pl-4"
          placeholder="I led a team that…"
          onSend={(text) => {
            const place = commandOf(text);
            if (place) {
              return onOpen(place);
            }
            if (text) {
              onTalk();
            }
            return false;
          }}
        />
        <View role="group" aria-label="Canned actions" className="gap-2">
          {cannedActions.map((action) => (
            <Button
              key={action.label}
              className="h-auto items-start justify-start px-4 py-3"
              onPress={() => {
                studio.start(action.label);
                onTalk();
              }}
            >
              <View className="min-w-0 flex-1 gap-0.5">
                <Text variant="label" className="font-semibold">
                  {action.label}
                </Text>
                <Text variant="caption" className="text-fg-muted">
                  {action.detail}
                </Text>
              </View>
            </Button>
          ))}
        </View>
        <View className="gap-3">
          <View className="flex-row flex-wrap items-center gap-2">
            <Text variant="caption" tone="subtle" className="mr-1">
              Go to
            </Text>
            {others.map((place) => (
              <Button key={place} size="small" onPress={() => onOpen(place)}>
                <Text variant="label">{placeLabels[place]}</Text>
                {counts[place] ? (
                  <Text variant="caption" className="ml-2 text-fg-subtle tabular-nums">
                    {counts[place]}
                  </Text>
                ) : null}
              </Button>
            ))}
          </View>
          <Text variant="caption" tone="subtle">
            You can also type “jobs”, “bank” or “profile”.
          </Text>
          {studio.questionOpen ? (
            <View className="flex-row flex-wrap items-center gap-2">
              <Text variant="caption" tone="subtle">
                The studio has 1 question for you.
              </Text>
              <Button size="small" onPress={() => onTalk(true)}>
                Answer it
              </Button>
            </View>
          ) : null}
        </View>
      </View>
    </ScrollView>
  );
}

function Conversation({
  studio,
  withQuestion,
  onDone,
  onOpen,
}: {
  readonly studio: Studio;
  readonly withQuestion: boolean;
  readonly onDone: () => void;
  readonly onOpen: (place: Place) => boolean;
}) {
  const scroll = useRef<ScrollView>(null);
  return (
    <View role="main" className="min-h-0 flex-1">
      <View className="mx-auto h-14 w-full max-w-xl flex-row items-center justify-between px-4">
        <Text variant="label" tone="muted">
          Home
        </Text>
        <Button size="small" onPress={onDone}>
          New chat
        </Button>
      </View>
      <ScrollView
        ref={scroll}
        className="flex-1"
        contentContainerClassName="mx-auto w-full max-w-xl grow justify-end px-4 py-4"
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
      >
        <View className="gap-5">
          <Thread studio={studio} onOpen={onOpen} />
          {withQuestion ? <Question studio={studio} /> : null}
        </View>
      </ScrollView>
      <View className="mx-auto w-full max-w-xl gap-2 px-4 pt-2 pb-4">
        <StudioInput
          studio={studio}
          placeholder="Reply, or type “jobs” to go there"
          autoFocus
          onSend={(text) => {
            const place = commandOf(text);
            return place ? onOpen(place) : false;
          }}
        />
      </View>
    </View>
  );
}

export function FrontDoor({ initialPlace }: { readonly initialPlace: Place }) {
  const studio = useStudio({ seeded: false });
  const [place, setPlace] = useState(initialPlace);
  const [talking, setTalking] = useState(false);
  const [asked, setAsked] = useState(false);
  const open = (next: Place) => {
    setPlace(next);
    return true;
  };

  if (place !== 'home') {
    return (
      <View className="min-h-0 flex-1 bg-bg">
        <View className="border-b border-line bg-surface">
          <View className="mx-auto h-14 w-full max-w-xl flex-row items-center gap-3 px-4">
            <Button size="small" onPress={() => setPlace('home')}>
              {talking ? 'Back to the chat' : 'Back to Home'}
            </Button>
          </View>
        </View>
        <ScrollView
          className="flex-1"
          contentContainerClassName="mx-auto w-full max-w-xl gap-4 px-4 py-6"
        >
          <View role="main" className="gap-4">
            <Text variant="heading" className="px-4">
              {placeLabels[place]}
            </Text>
            <PlaceBody place={place} studio={studio} />
          </View>
        </ScrollView>
      </View>
    );
  }
  if (talking) {
    return (
      <View className="min-h-0 flex-1 bg-bg">
        <Conversation
          studio={studio}
          withQuestion={asked}
          onOpen={open}
          onDone={() => {
            studio.clear();
            setAsked(false);
            setTalking(false);
          }}
        />
      </View>
    );
  }
  return (
    <View className="min-h-0 flex-1 bg-bg">
      <Launcher
        studio={studio}
        onOpen={open}
        onTalk={(withQuestion) => {
          setAsked(Boolean(withQuestion));
          setTalking(true);
        }}
      />
    </View>
  );
}
