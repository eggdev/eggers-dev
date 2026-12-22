import * as Suggestions from '@repo/bank/contract/suggestions';
import * as SuggestionRepo from '@repo/bank/repo/suggestions';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Effect } from 'effect';

/** Deletes a suggestion. The text it was for stays as it is. One that is gone already changes nothing. */
export const dismissSuggestionServer = serverChange(Suggestions.dismissSuggestion, {
  run: (input, { db, actor }) =>
    SuggestionRepo.deleteSuggestionRow(db, actor.organizationId, input.id).pipe(
      Effect.map((rows) => rows.map(SuggestionRepo.suggestionRemoval)),
    ),
});
