import { publicChatLimits } from '@repo/chat/contract/public-chat';
import { defineContract } from '@repo/sync/contract/define';
import { list, shape, text } from '@repo/sync/contract/fields';
import { route } from '@repo/sync/contract/route';

/**
 * The chats of the product. The public chat answers a visitor from what the
 * owner made public. It has no record and no command: a question and its
 * answer change nothing, and nothing keeps them.
 */

const turn = shape({
  question: text({ max: publicChatLimits.question, min: 1 }),
  answer: text({ max: publicChatLimits.answer, min: 1 }),
});

/** The body of one question: the question, and the earlier turns of the talk, oldest first. */
export const publicQuestionFields = {
  question: text({ max: publicChatLimits.question, min: 1 }),
  turns: list(turn),
} as const;

/**
 * The public chat. The server of the public page passes on a visitor's
 * question, and the answer streams back as lines of `PublicChatEvent`.
 */
export const askPublic = route('chat/ask-public', {
  method: 'POST',
  path: '/public/chat',
  body: publicQuestionFields,
  says: "The server of the public page passes on a visitor's question, and streams back the answer from the public bank.",
});

/**
 * Whether the public chat answers: false with no model key. The server of
 * the public page reads it for each request, and hides the chat when it is
 * false.
 */
export const readPublicChat = route('chat/read-public', {
  method: 'GET',
  path: '/public/chat/status',
  body: 'none',
  says: 'The server of the public page reads whether the public chat answers, to show or hide it.',
});

export const chatContract = defineContract('chat', {
  records: [],
  commands: [],
  loads: [],
  routes: [askPublic, readPublicChat],
});
