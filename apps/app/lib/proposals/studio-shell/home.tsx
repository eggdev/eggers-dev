import { Button } from '@repo/design-system/ui/button';
import { ChatInput } from '@repo/design-system/ui/chat-input';
import { ChatMessage } from '@repo/design-system/ui/chat-message';
import { Icon } from '@repo/design-system/ui/icon';
import { List } from '@repo/design-system/ui/list';
import { PanelFooter } from '@repo/design-system/ui/shell';
import { Text } from '@repo/design-system/ui/text';
import { Fragment } from 'react';
import { ScrollView, View } from 'react-native';

import { Question, cannedActions } from '@/lib/proposals/app-shell-chat';
import { JobRow } from '@/lib/proposals/studio-shell/parts';
import { PlaceScreen } from '@/lib/proposals/studio-shell/place-screen';
import { useStudioShell } from '@/lib/proposals/studio-shell/studio';

/** The number of messages the sample chat starts with. */
const seeded = 2;

const actionIcons = {
  'Add a project': 'plus',
  'Add a job': 'plus',
  'Show new jobs': 'jobs',
} as const;

/** The input of Home: the canned actions over the full chat input. Send is the primary action. */
function HomeFooter() {
  const studio = useStudioShell();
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
            <Button key={action.label} size="compact" onPress={() => studio.start(action.label)}>
              <Icon name={actionIcons[action.label]} className="text-fg-muted" />
              <Text variant="caption" className="font-medium">
                {action.label}
              </Text>
            </Button>
          ))}
        </ScrollView>
        <ChatInput
          label="Message the studio"
          placeholder="Tell the studio about your work"
          value={studio.draft}
          onChangeText={(text) => studio.setDraft(text)}
          onSend={() => studio.send()}
          autoComplete="off"
        />
      </View>
    </PanelFooter>
  );
}

/**
 * Home: the conversation with the studio. A short talk starts at the top of
 * the panel. A long talk scrolls, and the view follows its newest message.
 */
export function HomeScreen() {
  const studio = useStudioShell();
  return (
    <PlaceScreen
      title="Home"
      scrollKey="home"
      stickToEnd
      footer={<HomeFooter />}
      contentClassName="mx-auto w-full max-w-xl grow px-4 pt-8 pb-4 desktop:px-0"
    >
      <View role="log" aria-label="Home chat" className="gap-6">
        {studio.messages.map((message, index) => (
          // The question for you follows the seeded talk, so new replies come after it.
          <Fragment key={message.id}>
            {index === seeded ? <Question studio={studio} /> : null}
            <ChatMessage from={message.from} name={message.from === 'app' ? 'Studio' : undefined}>
              {message.newJobs ? (
                <>
                  <Text variant="label" className="font-normal">
                    {message.text}
                  </Text>
                  <List aria-label="New jobs" className="mt-1 self-stretch">
                    {studio.newJobs.map((job) => (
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
        {studio.messages.length <= seeded ? <Question studio={studio} /> : null}
      </View>
    </PlaceScreen>
  );
}
