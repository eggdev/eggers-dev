import type {
  Answer,
  AskPublicChat,
  PublicPage,
} from '@features/public-page/components/public-page-source';
import { Button } from '@repo/design-system/ui/button';
import { ChatInput } from '@repo/design-system/ui/chat-input';
import { ChatMessage } from '@repo/design-system/ui/chat-message';
import { cn } from '@repo/design-system/ui/cn';
import { Text } from '@repo/design-system/ui/text';
import { useState } from 'react';
import { Platform, View } from 'react-native';

/** One question of a visitor, with the answer that the chat gave. */
type Turn = { readonly id: number; readonly question: string; readonly answer: Answer };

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

function AnswerBody({ answer }: { readonly answer: Answer }) {
  return (
    <View className="gap-2">
      <Text variant="body" className="text-pretty">
        {answer.text}
      </Text>
      {answer.points.length > 0 ? (
        <View role="list" className="gap-1.5">
          {answer.points.map((point) => (
            <View key={point} role="listitem" className="flex-row gap-2">
              <Text variant="body" tone="subtle" aria-hidden>
                –
              </Text>
              <Text variant="body" className="min-w-0 flex-1 text-pretty">
                {point}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

/**
 * The state of the public chat: the turns so far, the draft, and `ask`,
 * which adds a turn once the answer arrives.
 */
export function usePublicChat(page: PublicPage, askChat: AskPublicChat) {
  const [turns, setTurns] = useState<ReadonlyArray<Turn>>([]);
  const [draft, setDraft] = useState('');
  const ask = async (question: string) => {
    const text = question.trim();
    if (!text) {
      return;
    }
    setDraft('');
    const answer = await askChat(text, page);
    setTurns((previous) => [...previous, { id: previous.length, question: text, answer }]);
    showNewest();
  };
  return { turns, draft, setDraft, ask, asked: new Set(turns.map((turn) => turn.question)) };
}

type PublicChatState = ReturnType<typeof usePublicChat>;

/**
 * The public chat: the suggested questions and the talk. It speaks as the
 * owner, and says that an AI writes it.
 */
export function PublicChat({
  page,
  chat,
}: {
  readonly page: PublicPage;
  readonly chat: PublicChatState;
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
              disabled={chat.asked.has(question)}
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
              <ChatMessage from="app" name={`${page.first}, written by AI`}>
                <AnswerBody answer={turn.answer} />
              </ChatMessage>
            </View>
          ))}
        </View>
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
          autoComplete="off"
          enterKeyHint="send"
        />
      </View>
    </View>
  );
}
