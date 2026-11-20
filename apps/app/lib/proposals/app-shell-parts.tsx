import { Button } from '@repo/design-system/ui/button';
import { ChatInput } from '@repo/design-system/ui/chat-input';
import { ChatMessage } from '@repo/design-system/ui/chat-message';
import { cn } from '@repo/design-system/ui/cn';
import { List, ListHeader, ListItem, ListNote } from '@repo/design-system/ui/list';
import { Text } from '@repo/design-system/ui/text';
import { useState } from 'react';
import { View } from 'react-native';

/**
 * The parts that each direction of the app shell proposal shares: the sample
 * data, the Home chat and the body of each place. The people and companies
 * are invented. See docs/design/proposals/app-shell.md.
 */

export type Place = 'home' | 'bank' | 'jobs' | 'profile';

export const places: ReadonlyArray<{ id: Place; label: string; count?: string }> = [
  { id: 'home', label: 'Home' },
  { id: 'bank', label: 'Knowledge bank', count: '38' },
  { id: 'jobs', label: 'Jobs' },
  { id: 'profile', label: 'Profile' },
];

export const labelOf = (place: Place) => places.find((item) => item.id === place)?.label ?? '';

export const owner = { name: 'Robin Vale', studio: 'Studio' };

const cannedActions = ['Add a project', 'Add a job', 'Show new jobs'] as const;

type Message = { from: 'you' | 'app'; text: string };

const firstMessages: ReadonlyArray<Message> = [
  {
    from: 'you',
    text: 'At Brambleworks I moved the billing service onto a queue. Failed payments fell from 4% to 0.6%.',
  },
  {
    from: 'app',
    text: 'I added 2 facts to the project "Moving billing onto a queue so a slow card network never drops a payment" at Brambleworks: you led the move, and failed payments fell from 4% to 0.6%.',
  },
];

/** The messages of the Home chat and the line the owner writes. Send adds the line. */
export function useChat() {
  const [messages, setMessages] = useState<ReadonlyArray<Message>>(firstMessages);
  const [draft, setDraft] = useState('');
  const say = (text: string) => {
    const trimmed = text.trim();
    if (trimmed) {
      setMessages((list) => [...list, { from: 'you', text: trimmed }]);
      setDraft('');
    }
  };
  return { messages, draft, setDraft, send: () => say(draft), say };
}

export type Chat = ReturnType<typeof useChat>;

/** The messages of the Home chat, then the question that waits for the owner. */
export function ChatLog({ chat }: { readonly chat: Chat }) {
  return (
    <View role="log" aria-label="Home chat" className="gap-4">
      {chat.messages.map((message, index) => (
        <ChatMessage
          // The sample log only grows, so a position names one message.
          key={index}
          from={message.from}
          name={message.from === 'app' ? owner.studio : undefined}
        >
          {message.text}
        </ChatMessage>
      ))}
      <ChatMessage from="question" name="Question for you">
        <Text>Your role at Quillfeather Systems has no end date. Do you still work there?</Text>
        <View className="flex-row flex-wrap gap-2">
          <Button size="small" onPress={() => chat.say('Yes, I still work there.')}>
            Yes, I still work there
          </Button>
          <Button size="small" onPress={() => chat.say('I left in March 2024.')}>
            Add an end date
          </Button>
        </View>
      </ChatMessage>
    </View>
  );
}

/** The three canned actions. Each one starts its task in the Home chat. */
export function CannedActions({
  chat,
  className,
}: {
  readonly chat: Chat;
  readonly className?: string;
}) {
  return (
    <View
      role="group"
      aria-label="Canned actions"
      className={cn('flex-row flex-wrap gap-2', className)}
    >
      {cannedActions.map((action) => (
        <Button key={action} size="small" className="rounded-pill" onPress={() => chat.say(action)}>
          {action}
        </Button>
      ))}
    </View>
  );
}

/** The Home chat input. */
export function HomeInput({
  chat,
  className,
}: {
  readonly chat: Chat;
  readonly className?: string;
}) {
  return (
    <ChatInput
      label="Message the studio"
      placeholder="Tell the studio about your work"
      value={chat.draft}
      onChangeText={(text) => chat.setDraft(text)}
      onSend={() => chat.send()}
      className={className}
    />
  );
}

function Bank() {
  return (
    <View className="gap-3">
      <ListHeader>
        <Text variant="title">Brambleworks</Text>
        <Text variant="caption" tone="subtle">
          Staff engineer, 2021 to now
        </Text>
      </ListHeader>
      <List aria-label="Projects at Brambleworks">
        <ListItem className="py-3">
          <Text className="min-w-0 flex-1">
            Moving billing onto a queue so a slow card network never drops a payment
          </Text>
          <Text variant="caption" tone="subtle">
            6 facts
          </Text>
        </ListItem>
        <ListItem>
          <Text className="min-w-0 flex-1">Search for the support team</Text>
          <Text variant="caption" tone="subtle">
            Private
          </Text>
        </ListItem>
      </List>
    </View>
  );
}

function Jobs() {
  return (
    <View className="gap-3">
      <ListHeader>
        <Text variant="title">New</Text>
      </ListHeader>
      <ListNote>
        No new jobs since yesterday. The studio checks 12 watched companies each day.
      </ListNote>
      <ListHeader>
        <Text variant="title">Saved</Text>
      </ListHeader>
      <List aria-label="Saved jobs">
        <ListItem>
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1}>Platform engineer</Text>
            <Text variant="caption" tone="muted">
              Tidewater Labs, remote
            </Text>
          </View>
          <Text variant="label">8 Apply</Text>
        </ListItem>
      </List>
    </View>
  );
}

function Profile() {
  const rows = [
    ['Name', owner.name],
    ['Headline', 'Backend engineer who makes payments boring'],
    ['Email', 'robin@example.com'],
    ['Phone', ''],
  ] as const;
  return (
    <List aria-label="Profile">
      {rows.map(([label, value]) => (
        <ListItem key={label} className="py-2">
          <Text variant="label" tone="muted" className="w-24">
            {label}
          </Text>
          <Text tone={value ? 'default' : 'subtle'} className="min-w-0 flex-1">
            {value || 'Empty, so it stays off the public page'}
          </Text>
        </ListItem>
      ))}
    </List>
  );
}

const bodies = { bank: Bank, jobs: Jobs, profile: Profile };

/** The body of a place other than Home, under its heading. */
export function PlaceBody({ place }: { readonly place: Exclude<Place, 'home'> }) {
  const Body = bodies[place];
  return (
    <View className="gap-6">
      <ListHeader>
        <Text variant="heading">{labelOf(place)}</Text>
      </ListHeader>
      <Body />
    </View>
  );
}
