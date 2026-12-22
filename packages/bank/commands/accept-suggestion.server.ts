import * as AgentStats from '@repo/bank/contract/agent-stats';
import * as Limits from '@repo/bank/contract/limits';
import * as Suggestions from '@repo/bank/contract/suggestions';
import * as FindTechnologies from '@repo/bank/jobs/find-technologies';
import * as BankRepo from '@repo/bank/repo/bank';
import * as SuggestionRepo from '@repo/bank/repo/suggestions';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/**
 * Writes the text that the owner accepted into the part or the fact of the
 * suggestion, and deletes the suggestion, in one transaction. The text is
 * the owner's own, as they may have edited it, so it takes no grounding
 * check. A fact holds at most `bankLimits.fact` characters. A suggestion
 * that is gone, or whose record is gone, changes nothing. A fact that the
 * agent stats keep is refused.
 */
export const acceptSuggestionServer = serverChange(Suggestions.acceptSuggestion, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const { organizationId } = actor;
      const suggestion = yield* SuggestionRepo.findSuggestion(db, organizationId, input.id);
      if (!suggestion) {
        return [];
      }
      const text = input.text.trim();
      if (suggestion.part === 'fact' && text.length > Limits.bankLimits.fact) {
        return yield* refuse(
          'invalid-value',
          `A fact holds at most ${Limits.bankLimits.fact} characters. Shorten it first.`,
        );
      }
      const updatedAt = new Date(yield* Clock.currentTimeMillis);
      const removed = (yield* SuggestionRepo.deleteSuggestionRow(db, organizationId, input.id)).map(
        SuggestionRepo.suggestionRemoval,
      );
      if (suggestion.part === 'fact') {
        const fact = yield* BankRepo.findFact(db, organizationId, suggestion.recordId);
        if (!fact) {
          return removed;
        }
        if (AgentStats.isStatsFact(fact)) {
          return yield* refuse(
            'invalid-value',
            'Your agent stats keep this fact up to date, so its words are not changed by hand. Mark it Private, or delete it.',
          );
        }
        const saved = yield* BankRepo.saveFact(db, { ...fact, text, updatedAt });
        yield* FindTechnologies.queueTechnologies(db, organizationId, fact.projectId);
        return [BankRepo.factChange(saved), ...removed];
      }
      const project = yield* BankRepo.findProject(db, organizationId, suggestion.recordId);
      if (!project) {
        return removed;
      }
      const saved = yield* BankRepo.saveProject(db, {
        ...project,
        [suggestion.part]: text,
        updatedAt,
      });
      yield* FindTechnologies.queueTechnologies(db, organizationId, project.id);
      return [BankRepo.projectChange(saved), ...removed];
    }),
});
