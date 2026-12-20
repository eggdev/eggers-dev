import { ChatOffline, MessageFull } from '@features/studio/components/agent-footer';
import { EmptyState } from '@features/studio/components/parts';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { useStudio } from '@features/studio/components/studio-source';
import type {
  CannedAction,
  ChatMessage as Message,
  ModelSpendView,
  StudioChat,
} from '@features/studio/components/studio-source';
import { studioPaths } from '@features/studio/gate';
import type { StudioHref } from '@features/studio/gate';
import { studioChatLimits } from '@repo/chat/contract/chat';
import { Button } from '@repo/design-system/ui/button';
import { ChatInput } from '@repo/design-system/ui/chat-input';
import { ChatMessage } from '@repo/design-system/ui/chat-message';
import { Icon } from '@repo/design-system/ui/icon';
import { PanelFooter } from '@repo/design-system/ui/shell';
import { Text } from '@repo/design-system/ui/text';
import { ScrollView, View } from 'react-native';

/**
 * The canned actions of Home. Each one that the chat runs starts there.
 * Each other one, and each one while the chat is not connected, opens the
 * screen where the owner does the task by hand, so it works either way.
 */
const cannedActions: ReadonlyArray<{
  readonly label: string;
  readonly icon: 'plus' | 'jobs' | 'bank';
  readonly action: CannedAction;
  readonly href: StudioHref;
}> = [
  { label: 'Interview me', icon: 'bank', action: 'interview', href: studioPaths.bank },
  { label: 'Add a project', icon: 'plus', action: 'project', href: studioPaths.bank },
  { label: 'Add a job', icon: 'plus', action: 'job', href: studioPaths.addJob },
  { label: 'Show new jobs', icon: 'jobs', action: 'new-jobs', href: studioPaths.jobsAt('found') },
];

function ActionLabel({ action }: { readonly action: (typeof cannedActions)[number] }) {
  return (
    <>
      <Icon name={action.icon} className="text-fg-muted" />
      <Text variant="caption" className="font-medium">
        {action.label}
      </Text>
    </>
  );
}

/**
 * The input of Home: the canned actions over the full chat input. Send is the
 * primary action. A canned action that the chat runs, such as "Add a
 * project", starts in the chat. Each other one opens its screen: the form
 * that adds a job, or the jobs at Found.
 */
function HomeFooter({
  chat,
  modelSpend,
}: {
  readonly chat: StudioChat | null;
  readonly modelSpend: ModelSpendView | null;
}) {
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
          {cannedActions.map((action) =>
            chat?.acts.includes(action.action) ? (
              <Button
                key={action.label}
                size="compact"
                disabled={chat.busy}
                onPress={() => chat.act(action.action)}
              >
                <ActionLabel action={action} />
              </Button>
            ) : (
              <Link key={action.label} href={action.href}>
                <Button size="compact">
                  <ActionLabel action={action} />
                </Button>
              </Link>
            ),
          )}
        </ScrollView>
        {chat ? null : <ChatOffline />}
        <MessageFull draft={chat?.draft ?? ''} />
        <ChatInput
          label="Message the studio"
          placeholder="Tell the studio about your work"
          value={chat?.draft ?? ''}
          onChangeText={(text) => chat?.setDraft(text)}
          onSend={() => chat?.say(chat.draft)}
          disabled={!chat}
          maxLength={studioChatLimits.message}
          autoComplete="off"
        />
        {modelSpend ? (
          <Text variant="caption" tone="muted">
            {modelSpend.line}
          </Text>
        ) : null}
      </View>
    </PanelFooter>
  );
}

/** One message of the talk: its text, then each line of what the reply did. */
function MessageBody({ message }: { readonly message: Message }) {
  if (message.state === 'waiting') {
    return (
      <Text variant="label" tone="muted" role="status" className="font-normal">
        Thinking…
      </Text>
    );
  }
  return (
    <View className="gap-2">
      <Text
        variant="label"
        tone={message.state === 'failed' ? 'muted' : undefined}
        role={message.state === 'failed' ? 'alert' : undefined}
        className="font-normal whitespace-pre-line text-pretty"
      >
        {message.text}
      </Text>
      {message.points && message.points.length > 0 ? (
        <View role="list" className="gap-1.5">
          {message.points.map((point) => (
            <View key={point} role="listitem" className="flex-row gap-2">
              <Text variant="label" tone="subtle" aria-hidden className="font-normal">
                –
              </Text>
              <Text variant="label" className="min-w-0 flex-1 font-normal text-pretty">
                {point}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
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
          aria-busy={message.state === 'waiting'}
        >
          {message.from === 'you' ? message.text : <MessageBody message={message} />}
        </ChatMessage>
      ))}
    </View>
  );
}

/**
 * Home: the conversation with the studio. A short talk starts at the top of
 * the panel. A long talk scrolls, and the view follows its newest message.
 * Before the first message, and while the chat is not connected, Home says
 * what the chat is for and what the canned actions do. Under the input, one
 * line shows this month's model spend against its budget.
 */
export function HomeScreen() {
  const { chat, modelSpend, promptAlertJobs = [] } = useStudio();
  const { Link, PlaceScreen } = useStudioRouter();
  const talking = chat !== null && chat.messages.length > 0;
  const firstAlert = promptAlertJobs[0];
  return (
    <PlaceScreen
      title="Home"
      scrollKey="home"
      stickToEnd
      footer={<HomeFooter chat={chat} modelSpend={modelSpend} />}
      contentClassName="mx-auto w-full max-w-xl grow px-4 pt-8 pb-4 desktop:px-0"
    >
      {firstAlert ? (
        <View
          role="alert"
          className="mb-6 flex-row flex-wrap items-center justify-between gap-2 rounded-surface border border-danger bg-surface-raised p-3.5"
        >
          <View className="min-w-0 flex-1 gap-0.5">
            <Text variant="caption" tone="danger" className="font-semibold">
              {promptAlertJobs.length === 1
                ? 'Prompt-injection alert — auto-resume blocked'
                : `${promptAlertJobs.length} listings flagged with prompt-injection alerts`}
            </Text>
            <Text variant="caption" tone="muted" className="text-pretty">
              {promptAlertJobs.length === 1
                ? `${firstAlert.title.trim() || 'Untitled job'} at ${firstAlert.company.trim() || 'an unnamed company'}`
                : 'Auto-resumes are blocked for flagged listings. Review what they tried before acting.'}
            </Text>
          </View>
          <Link
            href={
              promptAlertJobs.length === 1
                ? studioPaths.job(firstAlert.id)
                : studioPaths.jobsAt('flagged')
            }
          >
            <Button size="compact">
              {promptAlertJobs.length === 1 ? 'Review listing' : 'View flagged'}
            </Button>
          </Link>
        </View>
      ) : null}
      {talking ? (
        <Talk chat={chat} />
      ) : (
        <EmptyState
          title="Your talk with the studio shows here"
          body={
            chat
              ? 'Tell the studio about your work, or pick “Interview me” to fill gaps in your bank and career direction. The actions above add a project, add a job, and show your new jobs.'
              : 'Tell the studio about your work here once the chat is connected. Until then, the actions above the input open the knowledge bank, the form that adds a job, and your new jobs.'
          }
        />
      )}
    </PlaceScreen>
  );
}
