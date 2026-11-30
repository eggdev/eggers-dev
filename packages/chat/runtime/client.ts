import { chatContract } from '@repo/chat/contract/chat';
import { clientPackage } from '@repo/sync/contract/define';

/**
 * The client half of the chat package: its contract, with no command and so
 * no local change. The client apps list it in `packages`, so the sync engine
 * knows each contract of the product.
 */
export const chatClient = clientPackage(chatContract, []);
