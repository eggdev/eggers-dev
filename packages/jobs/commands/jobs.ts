import {
  addContact,
  contactRecord,
  editApplication,
  editContact,
  followUpMostDays,
  followUpOf,
  isTimeOrEmpty,
  removeContact,
  withStage,
} from '@repo/jobs/contract/applications';
import { boardOf, postingKeyOf } from '@repo/jobs/contract/boards';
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
import { editedPreferences, preferenceListsOf } from '@repo/jobs/contract/preferences';
import { reconcilePromptAlerts, scanListingForInjections } from '@repo/jobs/contract/prompt-guard';
import { blankSource, setSource, sourceRecord } from '@repo/jobs/contract/sources';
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
  const current = preferenceListsOf(draft.get(preferencesRecord, preferencesId));
  draft.put(preferencesRecord, {
    id: preferencesId,
    ...editedPreferences(current, input),
    updatedAt: input.at,
  });
});

export const addJobLocal = localChange(addJob, (draft, input) => {
  const board = input.read ? boardOf(input.readUrl || input.url) : undefined;
  const company = input.company ?? '';
  const title = input.title ?? '';
  const place = input.place ?? '';
  const posting = input.posting ?? '';
  const promptAlerts = scanListingForInjections({ company, title, place, posting }).alerts;
  draft.put(jobRecord, {
    id: input.id,
    company,
    title,
    place,
    posting,
    url: input.url || input.readUrl || '',
    source: input.read ? 'link' : 'typed',
    postingKey: board?.postingId ? postingKeyOf(board, board.postingId) : '',
    companyId: '',
    stage: 'Found',
    listed: true,
    readState: input.read ? 'reading' : 'done',
    readProblem: '',
    ...(promptAlerts.length > 0 ? { promptAlerts } : {}),
    foundAt: input.at,
    updatedAt: input.at,
  });
});

export const editJobLocal = localChange(editJob, (draft, input) => {
  const current = draft.get(jobRecord, input.id);
  if (current) {
    const company = input.company ?? current.company;
    const title = input.title ?? current.title;
    const place = input.place ?? current.place;
    const posting = input.posting ?? current.posting;
    const promptAlerts = reconcilePromptAlerts(
      current.promptAlerts,
      { company, title, department: current.department ?? '', place, posting },
      undefined,
      input.posting !== undefined && input.posting !== current.posting,
    );
    draft.put(jobRecord, {
      ...current,
      company,
      title,
      place: input.place ?? current.place,
      posting,
      url: input.url ?? current.url,
      promptAlerts,
      updatedAt: input.at,
    });
  }
});

export const setStageLocal = localChange(setStage, (draft, input) => {
  const current = draft.get(jobRecord, input.id);
  if (current) {
    draft.put(jobRecord, { ...withStage(current, input.stage, input.at), updatedAt: input.at });
  }
});

export const deleteJobLocal = localChange(deleteJob, (draft, input) => {
  draft.remove(jobRecord, input.id);
});

/** A time the input names, when it is one; else the stored value. */
const timeOr = (value: string | null | undefined, stored: string) =>
  value !== null && value !== undefined && isTimeOrEmpty(value) ? value : stored;

/** Whether a number of days ahead makes a follow-up: 1 to 365. */
const followUpDaysOk = (days: number | null | undefined): days is number =>
  typeof days === 'number' && days >= 1 && days <= followUpMostDays;

export const editApplicationLocal = localChange(editApplication, (draft, input) => {
  const current = draft.get(jobRecord, input.id);
  if (current) {
    draft.put(jobRecord, {
      ...current,
      appliedVia: input.appliedVia ?? current.appliedVia ?? '',
      appliedAt: timeOr(input.appliedAt, current.appliedAt ?? ''),
      followUpAt: followUpDaysOk(input.followUpInDays)
        ? followUpOf(input.at, input.followUpInDays)
        : timeOr(input.followUpAt, current.followUpAt ?? ''),
      notes: input.notes ?? current.notes ?? '',
      updatedAt: input.at,
    });
  }
});

export const addContactLocal = localChange(addContact, (draft, input) => {
  if (!draft.get(jobRecord, input.jobId)) {
    return;
  }
  draft.put(contactRecord, {
    id: input.id,
    jobId: input.jobId,
    name: input.name.trim(),
    kind: input.kind,
    email: input.email.trim(),
    profileUrl: input.profileUrl.trim(),
    notes: input.notes.trim(),
    lastContactedAt: timeOr(input.lastContactedAt, ''),
    createdAt: input.at,
    updatedAt: input.at,
  });
});

export const editContactLocal = localChange(editContact, (draft, input) => {
  const current = draft.get(contactRecord, input.id);
  if (current) {
    draft.put(contactRecord, {
      ...current,
      name: input.name?.trim() || current.name,
      kind: input.kind ?? current.kind,
      email: input.email?.trim() ?? current.email,
      profileUrl: input.profileUrl?.trim() ?? current.profileUrl,
      notes: input.notes?.trim() ?? current.notes,
      lastContactedAt: input.contactedNow
        ? input.at
        : timeOr(input.lastContactedAt, current.lastContactedAt),
      updatedAt: input.at,
    });
  }
});

export const removeContactLocal = localChange(removeContact, (draft, input) => {
  draft.remove(contactRecord, input.id);
});

export const setSourceLocal = localChange(setSource, (draft, input) => {
  const current = draft.get(sourceRecord, input.id) ?? blankSource(input.id);
  draft.put(sourceRecord, { ...current, enabled: input.enabled, updatedAt: input.at });
});
