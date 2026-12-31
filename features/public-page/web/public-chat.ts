import * as ContactList from '@features/public-page/model/contact-list';
import * as ChatScreen from '@features/public-page/model/public-chat-screen';
import type { BrowserSessionStorage, Turn } from '@features/public-page/model/public-chat-screen';
import type { AskPublicChat, PublicPage } from '@features/public-page/model/public-page-source';
import { renderPublicMarkdown } from '@features/public-page/web/public-markdown';
import * as PublicChatContract from '@repo/chat/contract/public-chat';
import * as Alert from '@repo/design-system/ui/web/alert';
import { button } from '@repo/design-system/ui/web/button';
import { heading } from '@repo/design-system/ui/web/heading';
import { label } from '@repo/design-system/ui/web/label';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Typography from '@repo/design-system/ui/web/typography';
import { Html } from 'effect/ui/html';

const { ChatMessage, hasContact } = ChatScreen;

type Starter = { readonly label: string; readonly prompt: string };

function startersFor(page: PublicPage): ReadonlyArray<Starter> {
  return [
    {
      label: 'AI in production',
      prompt: `What AI systems and developer tools has ${page.first} shipped to production?`,
    },
    {
      label: 'Career',
      prompt: `Give me the concise summary of ${page.first}’s career with real metrics.`,
    },
    {
      label: 'Check fit',
      prompt: `If I paste a job description here, how do you evaluate whether ${page.first} is a strong fit, partial fit, or pass?`,
    },
    {
      label: 'Not a fit',
      prompt: `Where might ${page.first} not be the right fit, based strictly on public work?`,
    },
  ];
}

function answerBody(
  h: Html.H<ChatScreen.ChatMessage>,
  turn: Turn,
  page: PublicPage,
  status: { readonly busy: boolean; readonly full: boolean },
) {
  if (turn.state === 'waiting') {
    return h.div
      .key('waiting-answer')
      .attrs({ role: 'status', 'aria-label': 'Waiting for answer' })
      .class('flex flex-col gap-2 py-1')
      .children(skeleton(h, { height: 4, width: '75%' }), skeleton(h, { height: 4, width: '50%' }));
  }
  if (turn.state === 'failed') {
    return h.div
      .key('failed-answer')
      .class('flex flex-col items-start gap-2.5')
      .children(
        Alert.alert(h, {
          variant: 'destructive',
          size: 'sm',
          description: `No answer came. ${turn.reason}`,
        }),
        button(h, {
          variant: 'outline',
          size: 'sm',
          label: 'Try again',
          disabled: status.busy || status.full,
          onPress: ChatMessage.RetryTurn({ id: turn.id }),
        }),
      );
  }
  return h.div
    .key('streamed-answer')
    .attr('data-outward-copy', 'true')
    .class('flex flex-col gap-3')
    .children(
      renderPublicMarkdown(h, turn.answer, { streaming: turn.state === 'streaming' }),
      turn.state === 'unknown' &&
        hasContact(page) &&
        h.div
          .class('flex flex-col gap-1.5 rounded-surface bg-surface px-4 py-3')
          .children(
            Typography.muted(h).children(`Ask ${page.first} directly:`),
            ContactList.contactList(h, { contact: page.contact }),
          ),
    );
}

function composer(
  h: Html.H<ChatScreen.ChatMessage>,
  options: {
    readonly page: PublicPage;
    readonly draft: string;
    readonly canSend: boolean;
    readonly busy: boolean;
    readonly full: boolean;
    readonly compact: boolean;
    readonly inputId: string;
  },
) {
  const { page, draft, canSend, busy, full, compact, inputId } = options;
  let placeholder = 'Ask a question or paste a job description…';
  if (full) {
    placeholder = 'Question limit reached for this visit';
  } else if (compact) {
    placeholder = `Ask ${page.first} a follow-up…`;
  }
  const askButton = button(h, {
    variant: 'primary',
    size: 'sm',
    type: 'submit',
    label: 'Ask',
    disabled: !canSend,
    loading: busy,
    loadingLabel: 'Sending…',
  });
  return h.div.class('flex w-full flex-col gap-1.5').children(
    h.div.class(compact ? 'sr-only' : 'text-caption text-fg-muted').children(
      label(h)
        .attr('for', inputId)
        .children(compact ? `Follow-up for ${page.first}` : 'Question or job description'),
    ),
    h.form
      .attr('data-compact', compact ? 'true' : undefined)
      .class(
        `public-spotlight-composer flex w-full border border-line bg-surface transition-field duration-(--speed-quick) ease-out focus-within:border-line-strong ${
          compact
            ? 'flex-row items-center gap-3 rounded-surface px-3.5 py-2'
            : 'flex-col gap-3 rounded-surface px-4 pt-3.5 pb-2.5'
        }`,
      )
      .on('submit', () => (canSend ? ChatMessage.AskSubmitted({ question: draft }) : undefined))
      .children(
        textarea(h, { disabled: full, className: compact ? 'min-w-0 flex-1' : 'w-full' })
          .attrs({
            id: inputId,
            rows: compact ? '1' : '2',
            maxlength: String(PublicChatContract.publicChatLimits.question),
            placeholder,
            autocomplete: 'off',
            enterkeyhint: 'send',
          })
          .value(draft)
          .on('input', ({ value }) => ChatMessage.DraftChanged({ text: value }))
          .on(
            'keydown',
            ({ key, shift, composing }) =>
              key === 'Enter' && !shift && !composing && canSend
                ? ChatMessage.AskSubmitted({ question: draft })
                : undefined,
            { preventDefault: true },
          ),
        compact ? askButton : h.div.class('flex items-center justify-end').children(askButton),
      ),
  );
}

/**
 * Spotlight public chat island built with Effect UI (zero React, zero sync engine).
 * Empty state: calm centered prompt + expanding composer + 4 soft starter chips.
 * Active state: single-column bubble-free Markdown thread + docked bottom composer.
 */
export function makePublicChatIsland(askChat: AskPublicChat, storage?: BrowserSessionStorage) {
  return Html.component(ChatScreen.definition).make({
    ...ChatScreen.makePublicChatLogic(askChat, storage),
    view: (h, { page, turns, draft }) => {
      const busy = turns.some((turn) => turn.state === 'waiting' || turn.state === 'streaming');
      const waiting = turns.some((turn) => turn.state === 'waiting');
      const answered = turns.filter((turn) => turn.state !== 'failed');
      const remaining = PublicChatContract.publicChatLimits.questions - answered.length;
      const full = remaining <= 0;
      const canSend = draft.trim().length > 0 && !busy && !full;
      const starters = startersFor(page);

      let liveText = '';
      if (waiting) {
        liveText = 'Writing an answer.';
      } else if (full) {
        liveText = `That is the most questions for one visit. To ask more, reach ${page.first} directly.`;
      }

      if (turns.length === 0) {
        return h.div
          .class('@container flex flex-1 flex-col justify-between gap-8 pb-6 @md:gap-10')
          .children(
            h.div
              .class('flex flex-1 flex-col items-center justify-center gap-5 py-6 @md:py-12')
              .children(
                h.div
                  .class('flex flex-col items-center gap-1.5 text-center')
                  .children(
                    heading(h, 2).children(`Ask ${page.first} anything.`),
                    page.headline !== '' && Typography.muted(h).children(page.headline),
                  ),
                composer(h, {
                  page,
                  draft,
                  canSend,
                  busy,
                  full,
                  compact: false,
                  inputId: 'public-chat-home-input',
                }),
                h.div
                  .attrs({ role: 'list', 'aria-label': 'Suggested questions' })
                  .class(
                    'grid w-full grid-cols-2 gap-2.5 @md:flex @md:w-auto @md:flex-wrap @md:justify-center @md:gap-2',
                  )
                  .children(
                    starters.map((starter) =>
                      h.div
                        .key(starter.label)
                        .attrs({ role: 'listitem' })
                        .class('flex @md:w-auto')
                        .children(
                          button(h, {
                            variant: 'outline',
                            size: 'sm',
                            className: 'w-full',
                            label: starter.label,
                            disabled: busy || full,
                            onPress: ChatMessage.AskSubmitted({ question: starter.prompt }),
                          }),
                        ),
                    ),
                  ),
              ),
            h.div
              .class('flex justify-center')
              .children(Typography.muted(h).children('AI answering from public work only')),
          );
      }

      return h.div.class('flex flex-1 flex-col gap-6').children(
        h.div
          .attrs({ role: 'log', 'aria-label': 'Conversation' })
          .class('flex flex-1 flex-col gap-8 border-t border-line pt-6')
          .children(
            turns.map((turn) =>
              h.div
                .key(`turn-${turn.id}`)
                .attr('data-turn-id', String(turn.id))
                .class('flex scroll-mt-4 flex-col gap-3')
                .children(
                  h.div
                    .class('public-spotlight-question')
                    .children(heading(h, 2).children(turn.question)),
                  h.div
                    .attrs({
                      'aria-busy':
                        turn.state === 'waiting' || turn.state === 'streaming' ? 'true' : undefined,
                    })
                    .class('flex flex-col gap-2')
                    .children(answerBody(h, turn, page, { busy, full })),
                ),
            ),
          ),
        h.div
          .attrs({ role: 'status', 'aria-live': 'polite' })
          .class('sr-only')
          .children(Typography.muted(h).children(liveText)),
        h.div
          .attrs({ role: 'region', 'aria-label': 'Ask a question' })
          .class(
            'flex flex-col gap-2 bg-bg pt-2 pb-4 [@media(min-height:30rem)]:sticky [@media(min-height:30rem)]:bottom-0',
          )
          .children(
            full &&
              (hasContact(page)
                ? h.div
                    .class(
                      'flex flex-col gap-1.5 rounded-surface border border-line bg-surface px-4 py-3',
                    )
                    .children(
                      Typography.muted(h).children(
                        `Question limit reached for this visit. Reach ${page.first} directly:`,
                      ),
                      ContactList.contactList(h, { contact: page.contact }),
                    )
                : Typography.muted(h).children('Question limit reached for this visit.')),
            composer(h, {
              page,
              draft,
              canSend,
              busy,
              full,
              compact: true,
              inputId: 'public-chat-thread-input',
            }),
            h.div
              .class('flex flex-wrap items-center justify-center gap-x-3 gap-y-1')
              .children(
                Typography.muted(h).children('AI answering from public work only'),
                !full &&
                  remaining <= 3 &&
                  Typography.muted(h).children(
                    remaining === 1
                      ? '1 question left for this visit'
                      : `${remaining} questions left for this visit`,
                  ),
              ),
          ),
      );
    },
  });
}
