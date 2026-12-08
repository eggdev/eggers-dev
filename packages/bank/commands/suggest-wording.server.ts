import { isStatsFact } from '@repo/bank/contract/agent-stats';
import { suggestWording } from '@repo/bank/contract/suggestions';
import { queueSuggestion } from '@repo/bank/jobs/suggest-wording';
import { findFact } from '@repo/bank/repo/bank';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Effect } from 'effect';

/**
 * Marks the suggestion of one text as writing and asks for the model run
 * after the commit. A text that is gone or empty is refused: there is
 * nothing to reword. A fact that the agent stats keep is refused.
 */
export const suggestWordingServer = serverChange(suggestWording, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      if (input.part === 'fact') {
        const fact = yield* findFact(db, actor.organizationId, input.recordId);
        if (fact && isStatsFact(fact)) {
          return yield* refuse(
            'invalid-value',
            'Your agent stats keep this fact up to date, so its words are not changed by hand. Mark it Private, or delete it.',
          );
        }
      }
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
