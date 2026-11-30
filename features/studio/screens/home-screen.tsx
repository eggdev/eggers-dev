import { ChatOffline } from '@features/studio/components/agent-footer';
import { EmptyState } from '@features/studio/components/parts';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { useStudio } from '@features/studio/components/studio-source';
import type { StudioChat } from '@features/studio/components/studio-source';
import { studioPaths } from '@features/studio/gate';
import type { StudioHref } from '@features/studio/gate';
import { Button } from '@repo/design-system/ui/button';
import { ChatInput } from '@repo/design-system/ui/chat-input';
import { ChatMessage } from '@repo/design-system/ui/chat-message';
import { Icon } from '@repo/design-system/ui/icon';
import { PanelFooter } from '@repo/design-system/ui/shell';
import { Text } from '@repo/design-system/ui/text';
import { ScrollView, View } from 'react-native';

/**
 * The canned actions of Home. Each one opens the screen where the owner does
 * the task by hand, so it works whether the chat is connected or not.
 */
const cannedActions: ReadonlyArray<{
  readonly label: string;
  readonly icon: 'plus' | 'jobs';
  readonly href: StudioHref;
}> = [
  { label: 'Add a project', icon: 'plus', href: studioPaths.bank },
  { label: 'Add a job', icon: 'plus', href: studioPaths.addJob },
  { label: 'Show new jobs', icon: 'jobs', href: studioPaths.jobsAt('found') },
];

/**
 * The input of Home: the canned actions over the full chat input. Send is the
 * primary action. "Add a project" opens the knowledge bank, "Add a job" the
 * form that adds a job, and "Show new jobs" the jobs at Found.
 */
function HomeFooter({ chat }: { readonly chat: StudioChat | null }) {
  const { Link } = useStudioRouter();
  return (
    <PanelFooter>
      <View className="mx-auto w-full max-w-xl gap-2">
        {/* One row. On a narrow phone it scrolls sideways, edge to edge. */}
        <ScrollView
          horizontal
          role="group"
          aria-label="Canned actions"
          showsHorizontalScrollIndicator={false}
          className="-mx-3 grow-0 desktop:mx-0"
          contentContainerClassName="gap-1.5 px-3 py-1.5 desktop:px-0"
        >
          {cannedActions.map((action) => (
            <Link key={action.label} href={action.href}>
              <Button size="compact">
                <Icon name={action.icon} className="text-fg-muted" />
                <Text variant="caption" className="font-medium">
                  {action.label}
                </Text>
              </Button>
            </Link>
          ))}
        </ScrollView>
        {chat ? null : <ChatOffline />}
        <ChatInput
          label="Message the studio"
          placeholder="Tell the studio about your work"
          value={chat?.draft ?? ''}
          onChangeText={(text) => chat?.setDraft(text)}
          onSend={() => chat?.say(chat.draft)}
          disabled={!chat}
          autoComplete="off"
        />
      </View>
    </PanelFooter>
  );
}

/** The talk of the Home chat. */
function Talk({ chat }: { readonly chat: StudioChat }) {
  return (
    <View role="log" aria-label="Home chat" className="gap-6">
      {chat.messages.map((message) => (
        <ChatMessage
          key={message.id}
          from={message.from}
          name={message.from === 'app' ? 'Studio' : undefined}
        >
          {message.text}
        </ChatMessage>
      ))}
    </View>
  );
}

/**
 * Home: the conversation with the studio. A short talk starts at the top of
 * the panel. A long talk scrolls, and the view follows its newest message.
 * Before the first message, and while the chat is not connected, Home says
 * what the chat is for and what the canned actions do.
 */
export function HomeScreen() {
  const { chat } = useStudio();
  const { PlaceScreen } = useStudioRouter();
  const talking = chat !== null && chat.messages.length > 0;
  return (
    <PlaceScreen
      title="Home"
      scrollKey="home"
      stickToEnd
      footer={<HomeFooter chat={chat} />}
      contentClassName="mx-auto w-full max-w-xl grow px-4 pt-8 pb-4 desktop:px-0"
    >
      {talking ? (
        <Talk chat={chat} />
      ) : (
        <EmptyState
          title="Your talk with the studio shows here"
          body={
            chat
              ? 'Tell the studio about your work. The actions above the input open the knowledge bank, the form that adds a job, and your new jobs.'
              : 'Tell the studio about your work here once the chat is connected. Until then, the actions above the input open the knowledge bank, the form that adds a job, and your new jobs.'
          }
        />
      )}
    </PlaceScreen>
  );
}
