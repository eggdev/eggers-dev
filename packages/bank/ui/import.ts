import * as Bank from '@repo/bank/contract/bank';
import * as Credentials from '@repo/bank/contract/credentials';
import type { ImportPreview, Ticks } from '@repo/bank/contract/import-plan';
import * as ImportRun from '@repo/bank/contract/import-run';
import * as TechnologyCommands from '@repo/bank/contract/technology-commands';
import type { CommandDeclaration } from '@repo/sync/contract/command';
import type { CallOf, Fields } from '@repo/sync/contract/fields';
import * as Client from '@repo/sync/ui/client';
import { Clock, Effect } from 'effect';
import { SecureRandom } from 'effect/crypto';

const importWriters = Effect.gen(function* () {
  const pool = yield* Client.ClientSync;
  const now = yield* Clock.currentTimeMillis;
  const base = SecureRandom.uuidV4Unsafe();
  const at = new Date(now).toISOString();

  function write<F extends Fields>(command: CommandDeclaration<string, F>, input: CallOf<F>) {
    const stamped = { ...input, at };
    const transactionId = pool.run(command, stamped);
    return { transactionId, input: pool.isPending(transactionId) ? stamped : undefined };
  }

  const withId =
    <F extends Fields>(command: CommandDeclaration<string, F>) =>
    (input: CallOf<F> & { readonly id?: string }) =>
      write(command, { ...input, id: input.id ?? base });

  return {
    role: withId(Bank.addRole),
    project: withId(Bank.addProject),
    fact: withId(Bank.addFact),
    technology: (input) => write(TechnologyCommands.addTechnology, input),
    education: withId(Credentials.addEducation),
    certification: withId(Credentials.addCertification),
  } satisfies ImportRun.ImportWriters;
});

/** Applies the selected import locally with one timestamp and IDs in block order. */
export const addBankImport = Effect.fn('Bank.addBankImport')(function* (
  preview: ImportPreview,
  ticks: Ticks,
) {
  const write = yield* importWriters;
  return ImportRun.runImport(preview, ticks, write);
});

/** Retries missing records with the previous IDs and skips records the pool already holds. */
export const retryBankImport = Effect.fn('Bank.retryBankImport')(function* (
  run: ImportRun.ImportRun,
  heldOf: ImportRun.HeldOf,
) {
  const write = yield* importWriters;
  return ImportRun.retryImport(run, write, heldOf);
});
