import * as PublicChat from '@repo/chat/contract/public-chat';
import { Schema } from 'effect';

export const visitorChatFilter = Schema.Literals(PublicChat.visitorChatFilters);
const fitVerdict = Schema.Literals(PublicChat.fitVerdicts);
const visitorChatStatus = Schema.Literals(PublicChat.visitorChatStatuses);

const visitorChatTurn = Schema.Struct({
  id: Schema.String,
  visitor: Schema.String,
  visitorLabel: Schema.String,
  askedAt: Schema.Number,
  turnIndex: Schema.Int,
  question: Schema.String,
  answer: Schema.String,
  known: Schema.Boolean,
  fitVerdict,
  latencyMs: Schema.Int,
  status: visitorChatStatus,
});
export type VisitorChatTurn = typeof visitorChatTurn.Type;

export const visitorChatSummary = Schema.Struct({
  total: Schema.Int,
  last7Days: Schema.Int,
  unanswered: Schema.Int,
  fitChecks: Schema.Int,
  uniqueVisitors: Schema.Int,
});
export type VisitorChatSummary = typeof visitorChatSummary.Type;

export const visitorChatsResponse = Schema.Struct({
  summary: visitorChatSummary,
  turns: Schema.Array(visitorChatTurn),
});

export type VisitorChatsQuery = {
  readonly sinceMs?: number | undefined;
  readonly filter?: PublicChat.VisitorChatFilter | undefined;
  readonly limit?: number | undefined;
};
