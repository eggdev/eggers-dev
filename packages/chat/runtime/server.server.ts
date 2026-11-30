import { chatContract } from '@repo/chat/contract/chat';
import { askPublicRoute, readPublicChatRoute } from '@repo/chat/runtime/routes.server';
import { serverPackage } from '@repo/sync/service/server-package.server';

/**
 * The server half of the chat package: its HTTP routes. It has no table and
 * no command, since a chat answer changes nothing. The server app lists it in
 * `packages`.
 */
export const chatServer = serverPackage(chatContract, {
  changes: [],
  routes: [askPublicRoute, readPublicChatRoute],
});
