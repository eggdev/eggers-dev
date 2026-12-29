import * as Conversations from '@repo/chat/repo/conversations';
import type * as VisitorChats from '@repo/chat/types/visitor-chats';
import type * as SyncDb from '@repo/sync/service/database';

/** Reads recent public chat turns and summary counts for one organization. */
export function listVisitorChats(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  query: VisitorChats.VisitorChatsQuery = {},
) {
  return Conversations.listPublicTurns(db, organizationId, query);
}
