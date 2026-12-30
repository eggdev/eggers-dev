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
  isOwner: Schema.Boolean,
  location: Schema.String,
  org: Schema.String,
  source: Schema.String,
});
export type VisitorChatTurn = typeof visitorChatTurn.Type;

export const visitorChatSummary = Schema.Struct({
  total: Schema.Int,
  last7Days: Schema.Int,
  unanswered: Schema.Int,
  fitChecks: Schema.Int,
  uniqueVisitors: Schema.Int,
  ownerTests: Schema.Int,
});
export type VisitorChatSummary = typeof visitorChatSummary.Type;

export const visitorChatsResponse = Schema.Struct({
  summary: visitorChatSummary,
  turns: Schema.Array(visitorChatTurn),
});

export const markVisitorOwnerResponse = Schema.Struct({
  updated: Schema.Int,
});

export type VisitorChatsQuery = {
  readonly sinceMs?: number | undefined;
  readonly filter?: PublicChat.VisitorChatFilter | undefined;
  readonly includeOwner?: boolean | undefined;
  readonly limit?: number | undefined;
};

export type MarkVisitorOwnerInput = {
  readonly visitor?: string | undefined;
  readonly turnId?: string | undefined;
  readonly isOwner: boolean;
};
