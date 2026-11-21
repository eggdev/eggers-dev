import { Button } from '@repo/design-system/ui/button';
import { ChatInput } from '@repo/design-system/ui/chat-input';
import { ChatMessage } from '@repo/design-system/ui/chat-message';
import { cn, focusRing } from '@repo/design-system/ui/cn';
import { Text } from '@repo/design-system/ui/text';
import { Link } from 'one';
import type { Href } from 'one';
import { useState } from 'react';
import { Platform, View } from 'react-native';

import { owner, profileRows } from '@/lib/proposals/app-shell-data';
import { answerTo, contactDetails, suggestedQuestions } from '@/lib/proposals/public-page/answers';
import type { Answer } from '@/lib/proposals/public-page/answers';

const profile = (label: string) => profileRows.find(([name]) => name === label)?.[1] ?? '';

/** One question of a visitor, with the answer that the chat gave. */
type Turn = { readonly id: number; readonly question: string; readonly answer: Answer };

/** The side padding of the column, and its width: one reading column on each screen. */
const column = 'mx-auto w-full max-w-xl px-5';

/** A contact link: underlined text, with a 44 px target on a touch screen. */
const contactLink = cn(
  'rounded-control font-sans text-label text-fg underline decoration-line-strong underline-offset-4 active:text-fg-muted',
  Platform.select({
    web: 'transition-control duration-(--speed-quick) ease-out pointer-coarse:py-3 hover:decoration-fg',
  }),
  focusRing,
);

/** The contact details, each a real link. An empty field is not drawn. */
function Contact() {
  const links: Array<{ label: string; href: Href }> = [
    ...(contactDetails.email
      ? [{ label: contactDetails.email, href: `mailto:${contactDetails.email}` as const }]
      : []),
    ...(contactDetails.phone
      ? [{ label: contactDetails.phone, href: `tel:${contactDetails.phone}` as const }]
      : []),
    ...contactDetails.links.map((link) => ({ label: link, href: `https://${link}` as const })),
  ];
  return (
    <View
      role="list"
      aria-label="Contact details"
      className="flex-row flex-wrap gap-x-5 gap-y-1 pointer-coarse:gap-y-0"
    >
      {links.map((link) => (
        <View key={link.label} role="listitem">
          <Link href={link.href} className={contactLink}>
            {link.label}
          </Link>
        </View>
      ))}
      {contactDetails.place ? (
        <View role="listitem">
          <Text variant="label" tone="muted" className="font-normal pointer-coarse:py-3">
            {contactDetails.place}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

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

/**
 * The public page proposal: the profile and the public chat, for a visitor.
 * It reads no local database and opens no sync socket, so the build renders
 * the whole page, and the chat works once the script loads. The answers
 * come from `answers.ts`, which leaves out what the owner marked "Private".
 */
export function PublicPage() {
  const [turns, setTurns] = useState<ReadonlyArray<Turn>>([]);
  const [draft, setDraft] = useState('');
  const asked = new Set(turns.map((turn) => turn.question));
  const ask = (question: string) => {
    const text = question.trim();
    if (!text) {
      return;
    }
    setTurns((previous) => [
      ...previous,
      { id: previous.length, question: text, answer: answerTo(text) },
    ]);
    setDraft('');
    showNewest();
  };
  return (
    <View className="min-h-dvh bg-bg">
      <View role="main" className={cn(column, 'flex-1 gap-12 pt-12 pb-8 desktop:pt-24')}>
        <View className="gap-5">
          <View className="gap-2">
            <Text variant="heading" className="text-balance">
              {owner.name}
            </Text>
            <Text variant="body" tone="muted" className="text-pretty">
              {profile('Headline')}
            </Text>
          </View>
          <Contact />
          <Text variant="body" className="max-w-lg text-pretty">
            {profile('Pitch')}
          </Text>
        </View>
        <View className="gap-6 border-t border-line pt-10">
          <View className="gap-1">
            <Text variant="title">Ask about {owner.first}’s work</Text>
            <Text variant="caption" tone="muted" className="text-pretty">
              An AI answers from what {owner.first} has shared. It can be wrong.
            </Text>
          </View>
          <View role="list" aria-label="Suggested questions" className="flex-row flex-wrap gap-2">
            {suggestedQuestions.map((question) => (
              <View key={question} role="listitem">
                <Button size="small" disabled={asked.has(question)} onPress={() => ask(question)}>
                  <Text variant="label" className="font-normal">
                    {question}
                  </Text>
                </Button>
              </View>
            ))}
          </View>
          {turns.length > 0 ? (
            <View role="log" aria-label="Conversation" className="gap-6">
              {turns.map((turn) => (
                <View key={turn.id} className="gap-4">
                  <ChatMessage from="you">{turn.question}</ChatMessage>
                  <ChatMessage from="app" name={`For ${owner.first}`}>
                    <View className="gap-2">
                      <Text variant="body" className="text-pretty">
                        {turn.answer.text}
                      </Text>
                      {turn.answer.points.length > 0 ? (
                        <View role="list" className="gap-1.5">
                          {turn.answer.points.map((point) => (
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
                  </ChatMessage>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      </View>
      <View className="sticky bottom-0 bg-bg pb-safe">
        <View className={cn(column, 'pt-2 pb-4')}>
          <ChatInput
            label={`Ask about ${owner.first}’s work`}
            placeholder="Ask a question…"
            value={draft}
            onChangeText={(text) => setDraft(text)}
            onSend={() => ask(draft)}
            autoComplete="off"
            enterKeyHint="send"
          />
        </View>
      </View>
    </View>
  );
}
