import { editPreferences, jobsLimits, preferencesId } from '@repo/jobs/contract/jobs';
import { cleanList } from '@repo/jobs/contract/preferences';
import { findPreferences, preferencesChange, savePreferences } from '@repo/jobs/repo/jobs';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/** A list of the input, or the stored one when the input leaves it out, cleaned. */
const listOf = (given: ReadonlyArray<string> | null | undefined, stored: ReadonlyArray<string>) =>
  cleanList(given ?? stored);

/**
 * Writes the lists of the preferences that the input names. Each list is
 * kept trimmed, with no empty or repeated item. The server refuses a list
 * longer than the screen offers.
 */
export const editPreferencesServer = serverChange(editPreferences, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const { organizationId } = actor;
      const current = yield* findPreferences(db, organizationId);
      const lists = {
        titleWords: listOf(input.titleWords, current?.titleWords ?? []),
        excludedWords: listOf(input.excludedWords, current?.excludedWords ?? []),
        places: listOf(input.places, current?.places ?? []),
        leftOut: listOf(input.leftOut, current?.leftOut ?? []),
      };
      if (Object.values(lists).some((items) => items.length > jobsLimits.words)) {
        return yield* refuse('invalid-value', `Keep each list to ${jobsLimits.words} items.`);
      }
      const now = new Date(yield* Clock.currentTimeMillis);
      const row = yield* savePreferences(db, {
        id: preferencesId,
        organizationId,
        ...lists,
        remote: input.remote ?? current?.remote ?? false,
        updatedAt: now,
      });
      return [preferencesChange(row)];
    }),
});
