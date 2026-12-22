import * as ContactList from '@features/public-page/model/contact-list';
import * as ChatScreen from '@features/public-page/model/public-chat-screen';
import type { Turn } from '@features/public-page/model/public-chat-screen';
import type { AskPublicChat, PublicPage } from '@features/public-page/model/public-page-source';
import * as PublicChatContract from '@repo/chat/contract/public-chat';
import { button } from '@repo/design-system/ui/web/button';
import { heading } from '@repo/design-system/ui/web/heading';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import { text } from '@repo/design-system/ui/web/text';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Typography from '@repo/design-system/ui/web/typography';
import { Array } from 'effect';
import { Html } from 'effect/ui/html';

const { ChatMessage, hasContact } = ChatScreen;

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
      h.div.class('whitespace-pre-line').children(text(h).children(turn.answer.trim())),
      turn.state === 'unknown' &&
        hasContact(page) &&
        h.div
          .class('flex flex-col gap-1.5')
          .children(
            Typography.muted(h).children(`You can ask ${page.first} directly:`),
            ContactList.contactList(h, { contact: page.contact }),
          ),
    );
}

/**
 * Lightweight Effect UI island for the public page chat.
 * It carries zero sync engine, zero Studio code, and zero React.
 */
export function makePublicChatIsland(askChat: AskPublicChat) {
  return Html.component(ChatScreen.definition).make({
    ...ChatScreen.makePublicChatLogic(askChat),
    view: (h, { page, turns, draft }) => {
      const last = turns.at(-1);
      const busy = last?.state === 'waiting' || last?.state === 'streaming';
      const answered = turns.filter((turn) => turn.state !== 'failed');
      const full = answered.length >= PublicChatContract.publicChatLimits.questions;
      const asked = new Set(answered.map((turn) => turn.question));
      const canSend = draft.trim().length > 0 && !busy && !full;
      let liveText = '';
      if (last?.state === 'waiting') {
        liveText = 'Writing an answer.';
      } else if (full) {
        liveText = `That is the most questions for one visit. To ask more, reach ${page.first} directly.`;
      }

      return h.div.class('flex flex-col gap-6').children(
        h.section.class('flex flex-col gap-6 border-t border-line pt-10').children(
          h.div
            .class('flex flex-col gap-1')
            .children(
              heading(h, 2).children(`Ask about ${page.first}’s work`),
              Typography.muted(h).children(
                `An AI answers as ${page.first}, from what ${page.first} has shared. It can be wrong.`,
              ),
            ),
          Array.isReadonlyArrayNonEmpty(page.questions) &&
            h.div
              .attrs({ role: 'list', 'aria-label': 'Suggested questions' })
              .class('flex flex-wrap gap-2')
              .children(
                page.questions.map((question) =>
                  h.div
                    .key(question)
                    .attrs({ role: 'listitem' })
                    .children(
                      button(h, {
                        variant: 'outline',
                        size: 'sm',
                        label: question,
                        disabled: asked.has(question) || busy || full,
                        onPress: ChatMessage.AskSubmitted({ question }),
                      }),
                    ),
                ),
              ),
          Array.isReadonlyArrayNonEmpty(turns) &&
            h.div
              .attrs({ role: 'log', 'aria-label': 'Conversation' })
              .class('flex flex-col gap-6')
              .children(
                turns.map((turn) =>
                  h.div
                    .key(`turn-${turn.id}`)
                    .class('flex flex-col gap-4')
                    .children(
                      h.div
                        .class(
                          'ml-auto max-w-md rounded-surface bg-press px-4 py-2.5 font-sans text-body text-fg',
                        )
                        .children(turn.question),
                      h.div
                        .attrs({
                          'aria-busy':
                            turn.state === 'waiting' || turn.state === 'streaming'
                              ? 'true'
                              : undefined,
                        })
                        .class('flex flex-col gap-1.5')
                        .children(
                          Typography.muted(h).children(`${page.first}, written by AI`),
                          answerBody(h, turn, page),
                        ),
                    ),
                ),
              ),
          h.div
            .attr('role', 'status')
            .attr('aria-live', 'polite')
            .class(liveText ? '' : 'sr-only')
            .children(Typography.muted(h).children(liveText)),
        ),
        h.div
          .attrs({ role: 'region', 'aria-label': 'Ask a question' })
          .class('sticky bottom-0 bg-bg pt-2 pb-4')
          .children(
            h.form
              .class('flex items-end gap-2')
              .on('submit', () =>
                canSend ? ChatMessage.AskSubmitted({ question: draft }) : undefined,
              )
              .children(
                h.div.class('min-w-0 flex-1').children(
                  textarea(h, { disabled: full })
                    .attrs({
                      'aria-label': `Ask about ${page.first}’s work`,
                      placeholder: 'Ask a question…',
                      rows: '1',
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
                ),
                button(h, {
                  variant: 'primary',
                  label: 'Send',
                  type: 'submit',
                  disabled: !canSend,
                  loading: busy,
                  loadingLabel: 'Sending…',
                }),
              ),
          ),
      );
    },
  });
}
