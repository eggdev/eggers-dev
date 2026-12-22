import * as ContactList from '@features/public-page/model/contact-list';
import * as ChatScreen from '@features/public-page/model/public-chat-screen';
import type { Turn } from '@features/public-page/model/public-chat-screen';
import type { AskPublicChat, PublicPage } from '@features/public-page/model/public-page-source';
import { renderPublicMarkdown } from '@features/public-page/web/public-markdown';
import * as PublicChatContract from '@repo/chat/contract/public-chat';
import { button } from '@repo/design-system/ui/web/button';
import { heading } from '@repo/design-system/ui/web/heading';
import { label } from '@repo/design-system/ui/web/label';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import { text } from '@repo/design-system/ui/web/text';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Typography from '@repo/design-system/ui/web/typography';
import { Html } from 'effect/ui/html';

const { ChatMessage, hasContact } = ChatScreen;

type Starter = { readonly label: string; readonly prompt: string };

function startersFor(page: PublicPage): ReadonlyArray<Starter> {
  const firstQuestion = page.questions[0];
  return [
    {
      label: 'AI in production',
      prompt: `What AI and MCP systems has ${page.first} shipped to production?`,
    },
    {
      label: 'Career',
      prompt:
        firstQuestion && firstQuestion.length > 0
          ? `Give me the concise summary of ${page.first}’s career with real metrics.`
          : `What has ${page.first} worked on?`,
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

function answerBody(h: Html.H<ChatScreen.ChatMessage>, turn: Turn, page: PublicPage) {
  if (turn.state === 'waiting') {
    return h.div
      .attrs({ role: 'status', 'aria-label': 'Waiting for answer' })
      .class('flex flex-col gap-2 py-1')
      .children(skeleton(h, { height: 4, width: '75%' }), skeleton(h, { height: 4, width: '50%' }));
  }
  if (turn.state === 'failed') {
    return h.div
      .attr('role', 'alert')
      .class('text-error-fg')
      .children(text(h).children(`No answer came. ${turn.reason}`));
  }
  return h.div
    .class('flex flex-col gap-3')
    .children(
      renderPublicMarkdown(h, turn.answer, { streaming: turn.state === 'streaming' }),
      turn.state === 'unknown' &&
        hasContact(page) &&
        h.div
          .class('flex flex-col gap-1.5 border-l-2 border-line pl-3.5')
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
    readonly hint: string;
    readonly compact: boolean;
    readonly inputId: string;
  },
) {
  const { page, draft, canSend, busy, full, hint, compact, inputId } = options;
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
        compact
          ? askButton
          : h.div
              .class('flex items-center justify-between gap-3')
              .children(Typography.muted(h).children(hint), askButton),
      ),
  );
}

/**
 * Spotlight public chat island built with Effect UI (zero React, zero sync engine).
 * Empty state: calm centered prompt + expanding composer + 4 soft starter chips.
 * Active state: single-column bubble-free Markdown thread + docked bottom composer.
 */
export function makePublicChatIsland(askChat: AskPublicChat) {
  return Html.component(ChatScreen.definition).make({
    ...ChatScreen.makePublicChatLogic(askChat),
    view: (h, { page, turns, draft }) => {
      const last = turns.at(-1);
      const busy = last?.state === 'waiting' || last?.state === 'streaming';
      const answered = turns.filter((turn) => turn.state !== 'failed');
      const full = answered.length >= PublicChatContract.publicChatLimits.questions;
      const canSend = draft.trim().length > 0 && !busy && !full;
      const starters = startersFor(page);

      let liveText = '';
      if (last?.state === 'waiting') {
        liveText = 'Writing an answer.';
      } else if (full) {
        liveText = `That is the most questions for one visit. To ask more, reach ${page.first} directly.`;
      }

      if (turns.length === 0) {
        return h.div.class('flex flex-1 flex-col justify-between gap-10').children(
          h.div.class('flex flex-1 flex-col items-center justify-center gap-5 py-12').children(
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
              hint: 'Paste a JD for a straight fit/pass · Enter to ask',
              compact: false,
              inputId: 'public-chat-home-input',
            }),
            h.div
              .attrs({ role: 'list', 'aria-label': 'Suggested questions' })
              .class('flex flex-wrap justify-center gap-2')
              .children(
                starters.map((starter) =>
                  h.div
                    .key(starter.label)
                    .attrs({ role: 'listitem' })
                    .children(
                      button(h, {
                        variant: 'outline',
                        size: 'sm',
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
                .class('flex flex-col gap-3')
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
                    .children(
                      answerBody(h, turn, page),
                      turn.state === 'known' &&
                        Typography.muted(h).children(
                          `${page.first}, written by AI from public work`,
                        ),
                    ),
                ),
            ),
          ),
        h.div
          .attr('role', 'status')
          .attr('aria-live', 'polite')
          .class(liveText ? '' : 'sr-only')
          .children(Typography.muted(h).children(liveText)),
        h.div
          .attrs({ role: 'region', 'aria-label': 'Ask a question' })
          .class('sticky bottom-0 bg-bg pt-2 pb-4')
          .children(
            composer(h, {
              page,
              draft,
              canSend,
              busy,
              full,
              hint: '',
              compact: true,
              inputId: 'public-chat-thread-input',
            }),
          ),
      );
    },
  });
}
