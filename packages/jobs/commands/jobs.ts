import {
  addCompany,
  addJob,
  deleteJob,
  editCompany,
  editJob,
  editPreferences,
  jobRecord,
  preferencesId,
  preferencesRecord,
  removeCompany,
  setStage,
  watchedCompanyRecord,
} from '@repo/jobs/contract/jobs';
import { localChange } from '@repo/sync/contract/command';

/*
 * The local changes of jobs: what each command shows at once. They live in
 * one module, because each module of a local change loads before the first
 * paint of every page. The server half of each command is in its own
 * `<name>.server.ts`. `jobs/pull-now` waits for the server, so it has none.
 */

export const addCompanyLocal = localChange(addCompany, (draft, input) => {
  draft.put(watchedCompanyRecord, {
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

export const editCompanyLocal = localChange(editCompany, (draft, input) => {
  const current = draft.get(watchedCompanyRecord, input.id);
  if (!current) {
    return;
  }
  const boardUrl = input.boardUrl ?? current.boardUrl;
  // A new board has not been read yet.
  const read =
    boardUrl === current.boardUrl
      ? {}
      : { lastReadAt: '', lastPostingCount: 0, lastKeptCount: 0, lastProblem: '' as const };
  draft.put(watchedCompanyRecord, {
    ...current,
    ...read,
    name: input.name ?? current.name,
    boardUrl,
    updatedAt: input.at,
  });
});

export const removeCompanyLocal = localChange(removeCompany, (draft, input) => {
  draft.remove(watchedCompanyRecord, input.id);
});

export const editPreferencesLocal = localChange(editPreferences, (draft, input) => {
  const current = draft.get(preferencesRecord, preferencesId);
  draft.put(preferencesRecord, {
    id: preferencesId,
    titleWords: input.titleWords ?? current?.titleWords ?? [],
    excludedWords: input.excludedWords ?? current?.excludedWords ?? [],
    places: input.places ?? current?.places ?? [],
    remote: input.remote ?? current?.remote ?? false,
    leftOut: input.leftOut ?? current?.leftOut ?? [],
    updatedAt: input.at,
  });
});

export const addJobLocal = localChange(addJob, (draft, input) => {
  draft.put(jobRecord, {
    id: input.id,
    company: input.company ?? '',
    title: input.title ?? '',
    place: input.place ?? '',
    posting: input.posting ?? '',
    url: input.url,
    source: input.read ? 'link' : 'typed',
    postingKey: '',
    companyId: '',
    stage: 'Found',
    listed: true,
    readState: input.read ? 'reading' : 'done',
    readProblem: '',
    foundAt: input.at,
    updatedAt: input.at,
  });
});

export const editJobLocal = localChange(editJob, (draft, input) => {
  const current = draft.get(jobRecord, input.id);
  if (current) {
    draft.put(jobRecord, {
      ...current,
      company: input.company ?? current.company,
      title: input.title ?? current.title,
      place: input.place ?? current.place,
      posting: input.posting ?? current.posting,
      url: input.url ?? current.url,
      updatedAt: input.at,
    });
  }
});

export const setStageLocal = localChange(setStage, (draft, input) => {
  const current = draft.get(jobRecord, input.id);
  if (current) {
    draft.put(jobRecord, { ...current, stage: input.stage, updatedAt: input.at });
  }
});

export const deleteJobLocal = localChange(deleteJob, (draft, input) => {
  draft.remove(jobRecord, input.id);
});
