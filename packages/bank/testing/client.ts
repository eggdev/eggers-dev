import type { CommandDeclaration } from '@repo/sync/contract/command';
import * as ContractFields from '@repo/sync/contract/fields';
import type { CallOf, Fields, TypeOf } from '@repo/sync/contract/fields';
import type { Transaction } from '@repo/sync/types/protocol';
import type { SyncClient } from '@repo/sync/ui/client';

type QueuedClient = Pick<SyncClient, 'run'> & { readonly queue: () => ReadonlyArray<Transaction> };

/** Runs the command and reads the filled-in input the pool queued for the server. */
export function runWithInput<F extends Fields>(
  pool: QueuedClient,
  command: CommandDeclaration<string, F>,
  input: CallOf<F>,
): { readonly transactionId: string; readonly input: TypeOf<F> | undefined } {
  const transactionId = pool.run(command, input);
  const queued = pool.queue().find((entry) => entry.id === transactionId)?.input;
  return {
    transactionId,
    input: ContractFields.matches(command.input, queued) ? queued : undefined,
  };
}
