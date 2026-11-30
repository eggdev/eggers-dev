import { deleteFact } from '@repo/bank/contract/bank';
import { deleteFactRow, factRemoval } from '@repo/bank/repo/bank';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Effect } from 'effect';

/** Deletes one fact. A fact that is gone already changes nothing. */
export const deleteFactServer = serverChange(deleteFact, {
  run: (input, { db, actor }) =>
    deleteFactRow(db, actor.organizationId, input.id).pipe(
      Effect.map((rows) => rows.map(factRemoval)),
    ),
});
