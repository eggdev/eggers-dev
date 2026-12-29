import * as PublicChat from '@repo/chat/contract/public-chat';
import * as Define from '@repo/sync/contract/define';
import * as Fields from '@repo/sync/contract/fields';
import type { TypeOf } from '@repo/sync/contract/fields';
import { route } from '@repo/sync/contract/route';

/**
 * The chats of the product. The public chat answers a visitor from what the
 * owner made public. The Home chat answers the owner from the whole bank,
 * and names the facts that the studio then adds. Neither has a record or a
 * command: the server only reads, and nothing keeps a message.
 */

const turn = Fields.shape({
  question: Fields.text({ max: PublicChat.publicChatLimits.question, min: 1 }),
  answer: Fields.text({ max: PublicChat.publicChatLimits.answer, min: 1 }),
});

/** The body of one question: the question, and the earlier turns of the talk, oldest first. */
export const publicQuestionFields = {
  question: Fields.text({ max: PublicChat.publicChatLimits.question, min: 1 }),
  turns: Fields.list(turn),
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

/** The limits of one message to the Home chat. */
export const studioChatLimits = {
  /** The most characters of one message, the owner's or an earlier reply. */
  message: 4000,
  /** The most earlier turns that one message carries. */
  turns: 12,
  /** The most recent jobs to include in the prompt. */
  jobs: 60,
  /** The most jobs whose whole stored detail one message carries: the jobs it names. */
  details: 3,
  /** The most characters of the posting of one job in detail. */
  posting: 8000,
  /** The most open bank/profile gaps passed in interview mode. */
  coachGaps: 15,
  /** The most characters of the owner's current profile/direction summary in interview mode. */
  profileContext: 1200,
} as const;

const message = Fields.text({ max: studioChatLimits.message, min: 1 });

/**
 * The body of one message to the Home chat: the message, the earlier turns
 * of the talk, oldest first, and optional job context. A job with no rating
 * has a score of -1. The server fills in any omitted jobs or details.
 */
const jobSummary = Fields.shape({
  title: Fields.text({ max: 300 }),
  company: Fields.text({ max: 200 }),
  stage: Fields.text({ max: 40 }),
  score: 'integer',
});
const jobDetail = Fields.shape({
  title: Fields.text({ max: 300 }),
  company: Fields.text({ max: 200 }),
  place: Fields.text({ max: 300 }),
  url: Fields.text({ max: 2000 }),
  posting: Fields.text({ max: studioChatLimits.posting }),
  fit: Fields.text({ max: 4000 }),
});

export const studioMessageFields = {
  message,
  turns: Fields.list(
    Fields.shape({ said: message, answer: Fields.text({ max: studioChatLimits.message }) }),
  ),
  jobs: Fields.optional(Fields.list(jobSummary)),
  details: Fields.optional(Fields.list(jobDetail)),
  jobId: Fields.optional(Fields.text({ min: 1, max: 300 })),
  mode: Fields.optional(Fields.oneOf('default', 'interview')),
  coachGaps: Fields.optional(Fields.list(Fields.text({ max: 240 }))),
  profileContext: Fields.optional(Fields.text({ max: studioChatLimits.profileContext })),
} as const;

/** Omitted context is filled from the actor's organization. */
export type StudioChatInput = TypeOf<typeof studioMessageFields>;

/** The resolved context supplied to the model. */
export type StudioMessage = StudioChatInput & {
  readonly jobs: NonNullable<StudioChatInput['jobs']>;
  readonly details: NonNullable<StudioChatInput['details']>;
};

/**
 * The Home chat. The studio posts the owner's message, and the server answers
 * with a reply and the facts to add, from the whole bank, private parts too.
 * The server reads the bank as the actor of the request, so only the owner
 * gets an answer.
 */
export const askStudio = route('chat/ask-studio', {
  method: 'POST',
  path: '/studio/chat',
  body: studioMessageFields,
  says: "The studio posts the owner's message to the Home chat, and gets a reply and the facts to add.",
});

/**
 * This month's model spend, for the owner's line on Home. Its path sits
 * under the Home chat's, so the route of the API Worker and the dev proxy
 * that reach the Home chat reach it too.
 */
export const readModelSpend = route('chat/read-model-spend', {
  method: 'GET',
  path: '/studio/chat/spend',
  body: 'none',
  says: "The studio reads this month's model spend and budget, to show the owner on Home.",
});

/**
 * The body of `readModelSpend`: the dollars spent and held, the budget, the
 * day it resets, ISO, and whether the budget refused a call this month.
 */
export type ModelSpendBody = {
  readonly spentUsd: number;
  readonly budgetUsd: number;
  readonly resetsOn: string;
  readonly refused: boolean;
};

/**
 * Recent public chat turns and summary counts for the Studio Visitors screen.
 */
export const queryVisitors = route('chat/query-visitors', {
  method: 'GET',
  path: '/studio/query/visitors',
  body: 'none',
  says: 'The owner reads recent public chat conversations and summary counts.',
});

export const markVisitorOwnerFields = {
  visitor: Fields.optional(Fields.text({ min: 1, max: 128 })),
  turnId: Fields.optional(Fields.text({ min: 1, max: 128 })),
  isOwner: 'boolean',
} as const;

/**
 * Reclassifies one visitor's turns or a single turn as owner-test traffic or as a real visitor.
 */
export const markVisitorOwner = route('chat/mark-visitor-owner', {
  method: 'POST',
  path: '/studio/query/visitors/owner',
  body: markVisitorOwnerFields,
  says: 'The owner marks a visitor or turn as owner-test traffic or as a real visitor.',
});

export const chatContract = Define.defineContract('chat', {
  records: [],
  commands: [],
  loads: [],
  routes: [askPublic, readPublicChat, askStudio, readModelSpend, queryVisitors, markVisitorOwner],
});
