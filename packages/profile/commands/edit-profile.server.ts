import * as Checks from '@repo/profile/contract/checks';
import * as ProfileContract from '@repo/profile/contract/profile';
import * as ProfileRepo from '@repo/profile/repo/profile';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/** Whether the input names a field: a field left out is null or missing. */
function given<V>(value: V | null | undefined): value is V {
  return value !== null && value !== undefined;
}

/**
 * Writes the fields of the actor's organization's profile that the input
 * names. The first edit makes the profile. The server checks each value with
 * the checks that the studio runs, so a value that the studio would not send
 * is refused here too.
 */
export const editProfileServer = serverChange(ProfileContract.editProfile, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const edit = {
        ...(given(input.name) ? { name: input.name } : {}),
        ...(given(input.headline) ? { headline: input.headline } : {}),
        ...(given(input.pitch) ? { pitch: input.pitch } : {}),
        ...(given(input.howIWork) ? { howIWork: input.howIWork } : {}),
        ...(given(input.voice) ? { voice: input.voice } : {}),
        ...(given(input.email) ? { email: input.email } : {}),
        ...(given(input.phone) ? { phone: input.phone } : {}),
        ...(given(input.place) ? { place: input.place } : {}),
        ...(given(input.links) ? { links: input.links } : {}),
        ...(given(input.searchTitle) ? { searchTitle: input.searchTitle } : {}),
        ...(given(input.searchDescription) ? { searchDescription: input.searchDescription } : {}),
        ...(given(input.previewImage) ? { previewImage: input.previewImage } : {}),
        ...(given(input.showInSearch) ? { showInSearch: input.showInSearch } : {}),
      };
      const problem = Checks.editProblem(edit);
      if (problem) {
        return yield* refuse('invalid-value', problem);
      }
      const now = new Date(yield* Clock.currentTimeMillis).toISOString();
      const stored = yield* ProfileRepo.findProfile(db, actor.organizationId);
      const current = stored ? ProfileRepo.toRecord(stored) : ProfileContract.emptyProfile(now);
      const row = ProfileRepo.toRow({ ...current, ...edit, updatedAt: now }, actor.organizationId);
      return [ProfileRepo.toChange(yield* ProfileRepo.saveProfile(db, row))];
    }),
});
