import { ContactList } from '@features/public-page/components/contact-list';
import type { ContactLink } from '@features/public-page/components/contact-list';
import type {
  AskPublicChat,
  ChatTurn,
  PublicPage,
} from '@features/public-page/components/public-page-source';
import { publicChatLimits } from '@repo/chat/contract/public-chat';
import { Button } from '@repo/design-system/ui/button';
import { ChatInput } from '@repo/design-system/ui/chat-input';
import { ChatMessage } from '@repo/design-system/ui/chat-message';
import { cn } from '@repo/design-system/ui/cn';
import { Text } from '@repo/design-system/ui/text';
import { useState } from 'react';
import { Platform, View } from 'react-native';

/**
 * One question of a visitor and its answer, as it streams in. `waiting` has
 * no text yet. `unknown` is an answer that the bank cannot give, which shows
 * the contact details. `failed` shows why no answer came, in place of any
 * text that streamed before the failure.
 */
type Turn = {
  readonly id: number;
  readonly question: string;
  readonly answer: string;
  readonly state: 'waiting' | 'streaming' | 'known' | 'unknown' | 'failed';
  readonly reason: string;
};

/** The side padding of the column, and its width: one reading column on each screen. */
export const column = 'mx-auto w-full max-w-xl px-5';

/** Brings the newest answer into view, above the input at the foot of the page. */
function showNewest() {
  if (Platform.OS !== 'web') {
    return;
  }
  const still = globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches;
  globalThis.requestAnimationFrame(() => {
    globalThis.scrollTo({
      top: globalThis.document.documentElement.scrollHeight,
      behavior: still ? 'auto' : 'smooth',
    });
  });
}

/** Whether the contact details hold anything to show. */
const hasContact = (page: PublicPage) => Object.keys(page.contact).length > 0;

function AnswerBody({
  turn,
  page,
  Link,
}: {
  readonly turn: Turn;
  readonly page: PublicPage;
  readonly Link: ContactLink;
}) {
  if (turn.state === 'waiting') {
    return (
      <Text variant="body" tone="muted" role="status">
        Writing an answer…
      </Text>
    );
  }
  if (turn.state === 'failed') {
    return (
      <Text variant="body" tone="muted" role="alert" className="text-pretty">
        No answer came. {turn.reason}
      </Text>
    );
  }
  return (
    <View className="gap-3">
      <Text variant="body" className="whitespace-pre-line text-pretty">
        {turn.answer.trim()}
      </Text>
      {turn.state === 'unknown' && hasContact(page) ? (
        <View className="gap-1.5">
          <Text variant="caption" tone="muted">
            You can ask {page.first} directly:
          </Text>
          <ContactList contact={page.contact} Link={Link} />
        </View>
      ) : null}
    </View>
  );
}

/** The earlier turns that the model may read: each answer that ended, cut to the limit. */
const earlierTurns = (turns: ReadonlyArray<Turn>): ReadonlyArray<ChatTurn> =>
  turns
    .filter((turn) => turn.state === 'known' || turn.state === 'unknown')
    .map((turn) => ({
      question: turn.question,
      answer: turn.answer.slice(0, publicChatLimits.answer),
    }));

/**
 * The state of the public chat: the turns so far, the draft, and `ask`,
 * which adds a turn and fills it as the answer streams in. One answer
 * streams at a time, and one talk holds at most the questions of
 * `publicChatLimits`.
 */
export function usePublicChat(askChat: AskPublicChat) {
  const [turns, setTurns] = useState<ReadonlyArray<Turn>>([]);
  const [draft, setDraft] = useState('');
  const last = turns.at(-1);
  const busy = last?.state === 'waiting' || last?.state === 'streaming';
  // A failed turn got no answer, so it does not count toward the questions of a talk.
  const answered = turns.filter((turn) => turn.state !== 'failed');
  const full = answered.length >= publicChatLimits.questions;
  const ask = async (question: string) => {
    const text = question.trim();
    if (!text || busy || full) {
      return;
    }
    const id = turns.length;
    const earlier = earlierTurns(turns);
    const change = (update: (turn: Turn) => Turn) =>
      setTurns((previous) => previous.map((turn) => (turn.id === id ? update(turn) : turn)));
    setDraft('');
    setTurns((previous) => [
      ...previous,
      { id, question: text, answer: '', state: 'waiting', reason: '' },
    ]);
    showNewest();
    const end = await askChat({
      question: text,
      turns: earlier,
      onText: (piece) =>
        change((turn) => ({ ...turn, answer: turn.answer + piece, state: 'streaming' })),
    });
    change((turn) =>
      'failed' in end
        ? { ...turn, state: 'failed', reason: end.failed }
        : { ...turn, state: end.known ? 'known' : 'unknown' },
    );
    showNewest();
  };
  return {
    turns,
    draft,
    setDraft,
    ask,
    busy,
    full,
    asked: new Set(answered.map((turn) => turn.question)),
  };
}

type PublicChatState = ReturnType<typeof usePublicChat>;

/**
 * The public chat: the suggested questions and the talk. It speaks as the
 * owner, and says that an AI writes it.
 */
export function PublicChat({
  page,
  chat,
  Link,
}: {
  readonly page: PublicPage;
  readonly chat: PublicChatState;
  readonly Link: ContactLink;
}) {
  return (
    <View className="gap-6 border-t border-line pt-10">
      <View className="gap-1">
        <Text variant="title">Ask about {page.first}’s work</Text>
        <Text variant="caption" tone="muted" className="text-pretty">
          An AI answers as {page.first}, from what {page.first} has shared. It can be wrong.
        </Text>
      </View>
      <View role="list" aria-label="Suggested questions" className="flex-row flex-wrap gap-2">
        {page.questions.map((question) => (
          <View key={question} role="listitem">
            <Button
              size="small"
              disabled={chat.asked.has(question) || chat.busy || chat.full}
              onPress={() => chat.ask(question)}
            >
              <Text variant="label" className="font-normal">
                {question}
              </Text>
            </Button>
          </View>
        ))}
      </View>
      {chat.turns.length > 0 ? (
        <View role="log" aria-label="Conversation" className="gap-6">
          {chat.turns.map((turn) => (
            <View key={turn.id} className="gap-4">
              <ChatMessage from="you">{turn.question}</ChatMessage>
              <ChatMessage
                from="app"
                name={`${page.first}, written by AI`}
                aria-busy={turn.state === 'waiting' || turn.state === 'streaming'}
              >
                <AnswerBody turn={turn} page={page} Link={Link} />
              </ChatMessage>
            </View>
          ))}
        </View>
      ) : null}
      {chat.full ? (
        <Text variant="caption" tone="muted" role="status" className="text-pretty">
          That is the most questions for one visit. To ask more, reach {page.first} directly.
        </Text>
      ) : null}
    </View>
  );
}

/** The input of the public chat, at the foot of the page. It stays in view. */
export function PublicChatInput({
  page,
  chat,
}: {
  readonly page: PublicPage;
  readonly chat: PublicChatState;
}) {
  return (
    <View role="region" aria-label="Ask a question" className="sticky bottom-0 bg-bg pb-safe">
      <View className={cn(column, 'pt-2 pb-4')}>
        <ChatInput
          label={`Ask about ${page.first}’s work`}
          placeholder="Ask a question…"
          value={chat.draft}
          onChangeText={(text) => chat.setDraft(text)}
          onSend={() => chat.ask(chat.draft)}
          disabled={chat.full}
          maxLength={publicChatLimits.question}
          autoComplete="off"
          enterKeyHint="send"
        />
      </View>
    </View>
  );
}
