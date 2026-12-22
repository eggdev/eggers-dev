import * as Jobs from '@repo/jobs/contract/jobs';
import * as Preferences from '@repo/jobs/contract/preferences';
import * as Sources from '@repo/jobs/contract/sources';
import * as Command from '@repo/sync/contract/command';

/*
 * The local changes of jobs: what each command shows at once. They live in
 * one module, because each module of a local change loads before the first
 * paint of every page. The server half of each command is in its own
 * `<name>.server.ts`. Changes to query-backed records run on the server.
 */

export const addCompanyLocal = Command.localChange(Jobs.addCompany, (draft, input) => {
  draft.put(Jobs.watchedCompanyRecord, {
    id: input.id,
    name: input.name,
    boardUrl: input.boardUrl,
    lastReadAt: '',
    lastPostingCount: 0,
    lastKeptCount: 0,
    lastProblem: '',
    createdAt: input.at,
    updatedAt: input.at,
  });
});

export const editCompanyLocal = Command.localChange(Jobs.editCompany, (draft, input) => {
  const current = draft.get(Jobs.watchedCompanyRecord, input.id);
  if (!current) {
    return;
  }
  const boardUrl = input.boardUrl ?? current.boardUrl;
  // A new board has not been read yet.
  const read =
    boardUrl === current.boardUrl
      ? {}
      : { lastReadAt: '', lastPostingCount: 0, lastKeptCount: 0, lastProblem: '' as const };
  draft.put(Jobs.watchedCompanyRecord, {
    ...current,
    ...read,
    name: input.name ?? current.name,
    boardUrl,
    updatedAt: input.at,
  });
});

export const removeCompanyLocal = Command.localChange(Jobs.removeCompany, (draft, input) => {
  draft.remove(Jobs.watchedCompanyRecord, input.id);
});

export const editPreferencesLocal = Command.localChange(Jobs.editPreferences, (draft, input) => {
  const current = Preferences.preferenceListsOf(
    draft.get(Jobs.preferencesRecord, Jobs.preferencesId),
  );
  draft.put(Jobs.preferencesRecord, {
    id: Jobs.preferencesId,
    ...Preferences.editedPreferences(current, input),
    updatedAt: input.at,
  });
});

export const setSourceLocal = Command.localChange(Sources.setSource, (draft, input) => {
  const current = draft.get(Sources.sourceRecord, input.id) ?? Sources.blankSource(input.id);
  draft.put(Sources.sourceRecord, { ...current, enabled: input.enabled, updatedAt: input.at });
});
