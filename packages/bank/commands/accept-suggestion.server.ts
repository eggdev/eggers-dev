import { isStatsFact } from '@repo/bank/contract/agent-stats';
import { bankLimits } from '@repo/bank/contract/limits';
import { acceptSuggestion } from '@repo/bank/contract/suggestions';
import { queueTechnologies } from '@repo/bank/jobs/find-technologies';
import {
  factChange,
  findFact,
  findProject,
  projectChange,
  saveFact,
  saveProject,
} from '@repo/bank/repo/bank';
import {
  deleteSuggestionRow,
  findSuggestion,
  suggestionRemoval,
} from '@repo/bank/repo/suggestions';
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
export const acceptSuggestionServer = serverChange(acceptSuggestion, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const { organizationId } = actor;
      const suggestion = yield* findSuggestion(db, organizationId, input.id);
      if (!suggestion) {
        return [];
      }
      const text = input.text.trim();
      if (suggestion.part === 'fact' && text.length > bankLimits.fact) {
        return yield* refuse(
          'invalid-value',
          `A fact holds at most ${bankLimits.fact} characters. Shorten it first.`,
        );
      }
      const updatedAt = new Date(yield* Clock.currentTimeMillis);
      const removed = (yield* deleteSuggestionRow(db, organizationId, input.id)).map(
        suggestionRemoval,
      );
      if (suggestion.part === 'fact') {
        const fact = yield* findFact(db, organizationId, suggestion.recordId);
        if (!fact) {
          return removed;
        }
        if (isStatsFact(fact)) {
          return yield* refuse(
            'invalid-value',
            'Your agent stats keep this fact up to date, so its words are not changed by hand. Mark it Private, or delete it.',
          );
        }
        const saved = yield* saveFact(db, { ...fact, text, updatedAt });
        yield* queueTechnologies(db, organizationId, fact.projectId);
        return [factChange(saved), ...removed];
      }
      const project = yield* findProject(db, organizationId, suggestion.recordId);
      if (!project) {
        return removed;
      }
      const saved = yield* saveProject(db, { ...project, [suggestion.part]: text, updatedAt });
      yield* queueTechnologies(db, organizationId, project.id);
      return [projectChange(saved), ...removed];
    }),
});
