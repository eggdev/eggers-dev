import * as Applications from '@repo/jobs/contract/applications';
import * as CareerDirection from '@repo/jobs/contract/career-direction';
import * as HardStops from '@repo/jobs/contract/hard-stops';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as Preferences from '@repo/jobs/contract/preferences';
import * as JobsModule from '@repo/jobs/repo/jobs';
import * as Publication from '@repo/jobs/service/publication.server';
import { Clock, Effect } from 'effect';

/**
 * Writes the lists and the hard stops of the preferences that the input
 * names. Each list is kept trimmed, with no empty or repeated item, and the
 * workplaces in their own order. The server refuses a list longer than the
 * screen offers, and a pay floor that is not a whole number from 0 to 10
 * million.
 */
export const editPreferencesServer = Publication.serverChange(Jobs.editPreferences, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const { organizationId } = actor;
      const edited = Preferences.editedPreferences(
        Preferences.preferenceListsOf(yield* JobsModule.findPreferences(db, organizationId)),
        input,
      );
      const lists = {
        titleWords: Preferences.cleanList(edited.titleWords),
        excludedWords: Preferences.cleanList(edited.excludedWords),
        places: Preferences.cleanList(edited.places),
        leftOut: Preferences.cleanList(edited.leftOut),
      };
      if (Object.values(lists).some((items) => items.length > Jobs.jobsLimits.words)) {
        return yield* refuse('invalid-value', `Keep each list to ${Jobs.jobsLimits.words} items.`);
      }
      const authorizedIn = Preferences.cleanList(edited.authorizedIn);
      if (authorizedIn.length > HardStops.hardStopLimits.countries) {
        return yield* refuse(
          'invalid-value',
          `Keep the countries to ${HardStops.hardStopLimits.countries} items.`,
        );
      }
      const { payFloor } = edited;
      if (
        !Number.isInteger(payFloor) ||
        payFloor < 0 ||
        payFloor > HardStops.hardStopLimits.payFloor
      ) {
        return yield* refuse('invalid-value', 'The pay floor is a whole number up to 10,000,000.');
      }
      const row = yield* JobsModule.savePreferences(db, {
        id: Jobs.preferencesId,
        organizationId,
        ...edited,
        ...lists,
        authorizedIn,
        workplaces: Applications.workplaces.filter((workplace) =>
          edited.workplaces.includes(workplace),
        ),
        targetProblems: edited.targetProblems.trim(),
        careerDirection: edited.careerDirection.trim(),
        workPace: edited.workPace.trim(),
        targetStages: CareerDirection.cleanStages(edited.targetStages),
        priorities: CareerDirection.cleanPriorities(edited.priorities),
        updatedAt: new Date(yield* Clock.currentTimeMillis),
      });
      return [JobsModule.preferencesChange(row)];
    }),
});
