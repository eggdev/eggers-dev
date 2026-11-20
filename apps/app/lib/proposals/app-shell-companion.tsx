import { Button } from '@repo/design-system/ui/button';
import { List, ListHeader, ListItem } from '@repo/design-system/ui/list';
import { Nav, NavItem } from '@repo/design-system/ui/nav';
import { Text } from '@repo/design-system/ui/text';
import { useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';

import {
  ActionChips,
  Fit,
  Question,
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
 * Companion: content first, the chat follows. Home is a digest of the
 * information: the newest jobs, the latest facts and one question. The chat
 * is a panel that stays beside every place on a desktop, and a docked bar
 * that opens into a sheet on a phone.
 */

function Digest({
  studio,
  onOpen,
  onAnswer,
}: {
  readonly studio: Studio;
  readonly onOpen: (place: Place) => void;
  readonly onAnswer: () => void;
}) {
  return (
    <View className="gap-8">
      <View className="gap-1 px-4">
        <Text variant="heading">Home</Text>
        <Text variant="label" tone="muted" className="font-normal">
          {studio.newJobs.length} new jobs, {studio.recent.length} facts added lately, and{' '}
          {studio.questionOpen ? '1 question' : 'no questions'} for you.
        </Text>
      </View>
      <Question studio={studio} onAnswer={onAnswer} className="max-w-none self-stretch" />
      <View className="gap-8 desktop:flex-row desktop:items-start">
        <View className="min-w-0 gap-2 desktop:flex-1">
          <ListHeader>
            <Text variant="title">New jobs</Text>
            <Button size="small" onPress={() => onOpen('jobs')}>
              {`All ${studio.jobs.length} jobs`}
            </Button>
          </ListHeader>
          <List aria-label="New jobs">
            {studio.newJobs.slice(0, 5).map((job) => (
              <ListItem key={job.id} className="py-3">
                <View className="min-w-0 flex-1 gap-0.5">
                  <Text variant="label" numberOfLines={2}>
                    {job.title}
                  </Text>
                  <Text variant="caption" tone="muted" numberOfLines={1}>
                    {job.company} · {job.place}
                  </Text>
                </View>
                <Fit job={job} />
              </ListItem>
            ))}
          </List>
        </View>
        <View className="min-w-0 gap-2 desktop:flex-1">
          <ListHeader>
            <Text variant="title">Added to the bank</Text>
            <Button size="small" onPress={() => onOpen('bank')}>
              Open the bank
            </Button>
          </ListHeader>
          <List aria-label="Facts added lately">
            {studio.recent.slice(0, 5).map((fact, index) => (
              // The list only grows at the front, so text and place name a row.
              <ListItem key={`${index}-${fact.text}`} className="py-3">
                <View className="min-w-0 flex-1 gap-0.5">
                  <Text variant="label" className="font-normal">
                    {fact.text}
                  </Text>
                  <Text variant="caption" tone="subtle" numberOfLines={1}>
                    {fact.project}
                  </Text>
                </View>
              </ListItem>
            ))}
          </List>
        </View>
      </View>
    </View>
  );
}

/** The chat beside the content: the thread, the canned actions and the input. */
function ChatPanel({
  studio,
  onOpen,
  onClose,
  autoFocus,
}: {
  readonly studio: Studio;
  readonly onOpen: (place: Place) => void;
  readonly onClose?: () => void;
  readonly autoFocus?: boolean;
}) {
  const scroll = useRef<ScrollView>(null);
  return (
    <View role="complementary" aria-label="Studio chat" className="min-h-0 flex-1">
      <View className="h-12 flex-row items-center justify-between border-b border-line px-4">
        <Text variant="label" className="font-semibold">
          Studio
        </Text>
        {onClose ? (
          <Button size="small" onPress={onClose}>
            Close
          </Button>
        ) : null}
      </View>
      <ScrollView
        ref={scroll}
        className="flex-1"
        contentContainerClassName="grow justify-end px-4 py-4"
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
      >
        {studio.messages.length > 0 ? (
          <Thread studio={studio} onOpen={onOpen} />
        ) : (
          <Text variant="label" tone="muted" className="font-normal">
            Ask about a job, or tell the studio about your work. The chat stays here in every place.
          </Text>
        )}
      </ScrollView>
      <View className="gap-3 border-t border-line p-3">
        <ActionChips studio={studio} />
        <StudioInput studio={studio} placeholder="Ask or tell the studio" autoFocus={autoFocus} />
      </View>
    </View>
  );
}

export function Companion({ initialPlace }: { readonly initialPlace: Place }) {
  const studio = useStudio({ seeded: true });
  const [place, setPlace] = useState(initialPlace);
  // The phone sheet: closed, open, or open from the docked bar while the owner types.
  const [sheet, setSheet] = useState<'closed' | 'open' | 'typing'>('closed');
  const counts = countsOf(studio);
  const open = (next: Place) => {
    setPlace(next);
    setSheet('closed');
  };
  return (
    <View className="min-h-0 flex-1 bg-bg">
      <View role="banner" className="border-b border-line bg-surface">
        <View className="h-12 flex-row items-center gap-3 px-2">
          <Text
            variant="label"
            numberOfLines={1}
            className="hidden px-2 font-semibold desktop:flex"
          >
            {owner.name}
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <Nav variant="top" aria-label="Places">
              {placeOrder.map((item) => (
                <NavItem
                  key={item}
                  label={placeLabels[item]}
                  count={counts[item]}
                  selected={item === place}
                  onPress={() => open(item)}
                />
              ))}
            </Nav>
          </ScrollView>
        </View>
      </View>
      <View className="min-h-0 flex-1 desktop:flex-row">
        <ScrollView
          role="main"
          className="flex-1"
          contentContainerClassName="mx-auto w-full max-w-4xl px-4 py-6 desktop:px-8"
        >
          {place === 'home' ? (
            <Digest studio={studio} onOpen={open} onAnswer={() => setSheet('open')} />
          ) : (
            <View className="gap-4">
              <Text variant="heading" className="px-4">
                {placeLabels[place]}
              </Text>
              <PlaceBody place={place} studio={studio} />
            </View>
          )}
        </ScrollView>
        <View className="hidden w-96 shrink-0 border-l border-line bg-surface desktop:flex">
          <ChatPanel studio={studio} onOpen={open} />
        </View>
      </View>
      {sheet === 'closed' ? (
        <View className="gap-2 border-t border-line bg-surface px-3 pt-2 pb-3 desktop:hidden">
          <View className="flex-row items-center justify-between">
            <Text variant="caption" tone="subtle">
              {studio.messages.length} messages with the studio
            </Text>
            <Button size="small" onPress={() => setSheet('open')}>
              Open chat
            </Button>
          </View>
          <StudioInput
            studio={studio}
            placeholder="Ask or tell the studio"
            onSend={() => {
              setSheet('typing');
              return false;
            }}
          />
        </View>
      ) : (
        <View className="absolute inset-x-0 top-16 bottom-0 overflow-hidden rounded-t-surface border-t border-line-strong bg-surface desktop:hidden">
          <ChatPanel
            studio={studio}
            onOpen={open}
            onClose={() => setSheet('closed')}
            autoFocus={sheet === 'typing'}
          />
        </View>
      )}
    </View>
  );
}
