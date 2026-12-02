import { suggestWording } from '@repo/bank/contract/suggestions';
import { queueSuggestion } from '@repo/bank/jobs/suggest-wording';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Effect } from 'effect';

/**
 * Marks the suggestion of one text as writing and asks for the model run
 * after the commit. A text that is gone or empty is refused: there is
 * nothing to reword.
 */
export const suggestWordingServer = serverChange(suggestWording, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const changes = yield* queueSuggestion(
        db,
        actor.organizationId,
        input.part,
        input.recordId,
        `bank/suggestion:${actor.organizationId}:${input.part}:${input.recordId}:${input.at}`,
      );
      return (
        changes ??
        (yield* refuse(
          'invalid-value',
          'Write the text first. The studio rewords only what you wrote.',
        ))
      );
    }),
});
