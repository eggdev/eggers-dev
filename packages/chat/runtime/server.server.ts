import { chatContract } from '@repo/chat/contract/chat';
import {
  askPublicRoute,
  askStudioRoute,
  readPublicChatRoute,
} from '@repo/chat/runtime/routes.server';
import { serverPackage } from '@repo/sync/service/server-package.server';

/**
 * The server half of the chat package: its HTTP routes. It has no table and
 * no command: the server only reads, and the studio writes through the bank. The server app lists it in
 * `packages`.
 */
export const chatServer = serverPackage(chatContract, {
  changes: [],
  routes: [askPublicRoute, readPublicChatRoute, askStudioRoute],
});
