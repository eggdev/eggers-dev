import { dismissSuggestion } from '@repo/bank/contract/suggestions';
import { deleteSuggestionRow, suggestionRemoval } from '@repo/bank/repo/suggestions';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Effect } from 'effect';

/** Deletes a suggestion. The text it was for stays as it is. One that is gone already changes nothing. */
export const dismissSuggestionServer = serverChange(dismissSuggestion, {
  run: (input, { db, actor }) =>
    deleteSuggestionRow(db, actor.organizationId, input.id).pipe(
      Effect.map((rows) => rows.map(suggestionRemoval)),
    ),
});
