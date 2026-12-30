import * as Chat from '@repo/chat/contract/chat';
import * as VisitorChats from '@repo/chat/types/visitor-chats';
import * as Studio from '@repo/sync/ui/studio-http';
import { Effect } from 'effect';

export function queryVisitorChats(query: VisitorChats.VisitorChatsQuery = {}) {
  const params = new URLSearchParams();
  if (query.filter && query.filter !== 'all') {
    params.set('filter', query.filter);
  }
  if (query.includeOwner) {
    params.set('includeOwner', '1');
  }
  if (query.sinceMs !== undefined) {
    params.set('sinceMs', String(query.sinceMs));
  }
  if (query.limit !== undefined) {
    params.set('limit', String(query.limit));
  }
  const path = params.size ? `${Chat.queryVisitors.path}?${params}` : Chat.queryVisitors.path;
  return Studio.StudioHttp.pipe(
    Effect.flatMap((http) => http.getJson(path, VisitorChats.visitorChatsResponse)),
  );
}

export function markVisitorOwner(input: VisitorChats.MarkVisitorOwnerInput) {
  return Studio.StudioHttp.pipe(
    Effect.flatMap((http) =>
      http.postJson(Chat.markVisitorOwner.path, input, VisitorChats.markVisitorOwnerResponse),
    ),
  );
}
