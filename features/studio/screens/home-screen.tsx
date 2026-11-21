import { ChatOffline } from '@features/studio/components/agent-footer';
import { EmptyState, JobRow } from '@features/studio/components/parts';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { newJobsOf, useStudio } from '@features/studio/components/studio-source';
import type { CannedAction, StudioChat } from '@features/studio/components/studio-source';
import { studioPaths } from '@features/studio/gate';
import { Button } from '@repo/design-system/ui/button';
import { ChatInput } from '@repo/design-system/ui/chat-input';
import { ChatMessage } from '@repo/design-system/ui/chat-message';
import { Icon } from '@repo/design-system/ui/icon';
import { List } from '@repo/design-system/ui/list';
import { PanelFooter } from '@repo/design-system/ui/shell';
import { Text } from '@repo/design-system/ui/text';
import { Fragment } from 'react';
import { ScrollView, View } from 'react-native';

const actionIcons: Record<CannedAction, 'plus' | 'jobs'> = {
  'Add a project': 'plus',
  'Add a job': 'plus',
  'Show new jobs': 'jobs',
};

/**
 * The input of Home: the canned actions over the full chat input. Send is the
 * primary action. "Add a project" opens the knowledge bank, where the owner
 * adds a role or a project by hand: the chat cannot write to the bank yet.
 */
function HomeFooter({ chat }: { readonly chat: StudioChat | null }) {
  const { navigate } = useStudioRouter();
  return (
    <PanelFooter>
      <View className="mx-auto w-full max-w-xl gap-2">
        {chat ? (
          // One row. On a narrow phone it scrolls sideways, edge to edge.
          <ScrollView
            horizontal
            role="group"
            aria-label="Canned actions"
            showsHorizontalScrollIndicator={false}
            className="-mx-3 grow-0 desktop:mx-0"
            contentContainerClassName="gap-1.5 px-3 py-1.5 desktop:px-0"
          >
            {chat.actions.map((action) => (
              <Button
                key={action}
                size="compact"
                onPress={() =>
                  action === 'Add a project' ? navigate(studioPaths.bank) : chat.start(action)
                }
              >
                <Icon name={actionIcons[action]} className="text-fg-muted" />
                <Text variant="caption" className="font-medium">
                  {action}
                </Text>
              </Button>
            ))}
          </ScrollView>
        ) : (
          <ChatOffline />
        )}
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

/** The question for you, with its answers. */
function Question({ chat }: { readonly chat: StudioChat }) {
  if (!chat.question) {
    return null;
  }
  return (
    <ChatMessage from="question" name="Question for you">
      <Text>{chat.question.text}</Text>
      <View className="flex-row flex-wrap gap-2">
        {chat.question.answers.map((answer) => (
          <Button key={answer} size="small" onPress={() => chat.answer(answer)}>
            {answer}
          </Button>
        ))}
      </View>
    </ChatMessage>
  );
}

/** The talk of the Home chat. The question for you sits at its place in the talk. */
function Talk({ chat }: { readonly chat: StudioChat }) {
  const studio = useStudio();
  const at = chat.question?.after ?? -1;
  return (
    <View role="log" aria-label="Home chat" className="gap-6">
      {chat.messages.map((message, index) => (
        <Fragment key={message.id}>
          {index === at ? <Question chat={chat} /> : null}
          <ChatMessage from={message.from} name={message.from === 'app' ? 'Studio' : undefined}>
            {message.newJobs ? (
              <>
                <Text variant="label" className="font-normal">
                  {message.text}
                </Text>
                <List aria-label="New jobs" className="mt-1 self-stretch">
                  {newJobsOf(studio).map((job) => (
                    <JobRow key={job.id} job={job} />
                  ))}
                </List>
              </>
            ) : (
              message.text
            )}
          </ChatMessage>
        </Fragment>
      ))}
      {chat.messages.length <= at ? <Question chat={chat} /> : null}
    </View>
  );
}

/**
 * Home: the conversation with the studio. A short talk starts at the top of
 * the panel. A long talk scrolls, and the view follows its newest message.
 * While the chat is not connected, Home says what it holds once it is.
 */
export function HomeScreen() {
  const { chat } = useStudio();
  const { PlaceScreen } = useStudioRouter();
  return (
    <PlaceScreen
      title="Home"
      scrollKey="home"
      stickToEnd
      footer={<HomeFooter chat={chat} />}
      contentClassName="mx-auto w-full max-w-xl grow px-4 pt-8 pb-4 desktop:px-0"
    >
      {chat ? (
        <Talk chat={chat} />
      ) : (
        <EmptyState
          title="Your talk with the studio shows here"
          body="Tell the studio about your work here once the chat is connected. Until then, add your roles, projects and facts in the knowledge bank."
        />
      )}
    </PlaceScreen>
  );
}
