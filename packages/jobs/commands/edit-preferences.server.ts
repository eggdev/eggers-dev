import { workplaces } from '@repo/jobs/contract/applications';
import { cleanPriorities, cleanStages } from '@repo/jobs/contract/career-direction';
import { hardStopLimits } from '@repo/jobs/contract/hard-stops';
import { editPreferences, jobsLimits, preferencesId } from '@repo/jobs/contract/jobs';
import { cleanList, editedPreferences, preferenceListsOf } from '@repo/jobs/contract/preferences';
import { findPreferences, preferencesChange, savePreferences } from '@repo/jobs/repo/jobs';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/**
 * Writes the lists and the hard stops of the preferences that the input
 * names. Each list is kept trimmed, with no empty or repeated item, and the
 * workplaces in their own order. The server refuses a list longer than the
 * screen offers, and a pay floor that is not a whole number from 0 to 10
 * million.
 */
export const editPreferencesServer = serverChange(editPreferences, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const { organizationId } = actor;
      const edited = editedPreferences(
        preferenceListsOf(yield* findPreferences(db, organizationId)),
        input,
      );
      const lists = {
        titleWords: cleanList(edited.titleWords),
        excludedWords: cleanList(edited.excludedWords),
        places: cleanList(edited.places),
        leftOut: cleanList(edited.leftOut),
      };
      if (Object.values(lists).some((items) => items.length > jobsLimits.words)) {
        return yield* refuse('invalid-value', `Keep each list to ${jobsLimits.words} items.`);
      }
      const authorizedIn = cleanList(edited.authorizedIn);
      if (authorizedIn.length > hardStopLimits.countries) {
        return yield* refuse(
          'invalid-value',
          `Keep the countries to ${hardStopLimits.countries} items.`,
        );
      }
      const { payFloor } = edited;
      if (!Number.isInteger(payFloor) || payFloor < 0 || payFloor > hardStopLimits.payFloor) {
        return yield* refuse('invalid-value', 'The pay floor is a whole number up to 10,000,000.');
      }
      const row = yield* savePreferences(db, {
        id: preferencesId,
        organizationId,
        ...edited,
        ...lists,
        authorizedIn,
        workplaces: workplaces.filter((workplace) => edited.workplaces.includes(workplace)),
        targetProblems: edited.targetProblems.trim(),
        careerDirection: edited.careerDirection.trim(),
        workPace: edited.workPace.trim(),
        targetStages: cleanStages(edited.targetStages),
        priorities: cleanPriorities(edited.priorities),
        updatedAt: new Date(yield* Clock.currentTimeMillis),
      });
      return [preferencesChange(row)];
    }),
});
