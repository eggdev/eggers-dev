import * as Chat from '@repo/chat/contract/chat';
import * as Define from '@repo/sync/contract/define';

/**
 * The client half of the chat package: its contract, with no command and so
 * no local change. The client apps list it in `packages`, so the sync engine
 * knows each contract of the product.
 */
export const chatClient = Define.clientPackage(Chat.chatContract, []);
