import * as AgentStats from '@repo/bank/contract/agent-stats';
import * as Suggestions from '@repo/bank/contract/suggestions';
import * as SuggestWording from '@repo/bank/jobs/suggest-wording';
import * as BankRepo from '@repo/bank/repo/bank';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Effect } from 'effect';

/**
 * Marks the suggestion of one text as writing and asks for the model run
 * after the commit. A text that is gone or empty is refused: there is
 * nothing to reword. A fact that the agent stats keep is refused.
 */
export const suggestWordingServer = serverChange(Suggestions.suggestWording, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      if (input.part === 'fact') {
        const fact = yield* BankRepo.findFact(db, actor.organizationId, input.recordId);
        if (fact && AgentStats.isStatsFact(fact)) {
          return yield* refuse(
            'invalid-value',
            'Your agent stats keep this fact up to date, so its words are not changed by hand. Mark it Private, or delete it.',
          );
        }
      }
      const changes = yield* SuggestWording.queueSuggestion(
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
