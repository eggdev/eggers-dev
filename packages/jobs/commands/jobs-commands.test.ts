import { expect, test } from 'bun:test';

import {
  addCompany,
  addJob,
  deleteJob,
  editCompany,
  editPreferences,
  jobRecord,
  preferencesId,
  preferencesRecord,
  setStage,
  watchedCompanyRecord,
} from '@repo/jobs/contract/jobs';
import { jobsClient } from '@repo/jobs/runtime/client';
import { createPool } from '@repo/sync/runtime/pool';

const at = '2026-11-21T12:00:00.000Z';

test('the local changes show a company, a job, its stage and the preferences at once', () => {
  const pool = createPool(jobsClient.localChanges, jobsClient.contract);
  const companyId =
    pool.runStamped(addCompany, {
      name: 'Fernwick',
      boardUrl: 'https://job-boards.greenhouse.io/fernwick',
      at,
    }).input?.id ?? '';
  const company = pool.get(watchedCompanyRecord, companyId);
  expect(company).toMatchObject({ name: 'Fernwick', lastReadAt: '', lastProblem: '' });

  pool.run(editCompany, { id: companyId, boardUrl: 'https://jobs.lever.co/fernwick', at });
  expect(pool.get(watchedCompanyRecord, companyId)?.boardUrl).toBe(
    'https://jobs.lever.co/fernwick',
  );

  const linked =
    pool.runStamped(addJob, { url: 'https://jobs.lever.co/fernwick/abc', read: true, at }).input
      ?.id ?? '';
  expect(pool.get(jobRecord, linked)).toMatchObject({
    source: 'link',
    readState: 'reading',
    stage: 'Found',
  });
  pool.run(setStage, { id: linked, stage: 'Applied', at });
  expect(pool.get(jobRecord, linked)?.stage).toBe('Applied');
  pool.run(deleteJob, { id: linked });
  expect(pool.get(jobRecord, linked)).toBeUndefined();

  pool.run(editPreferences, { places: ['Oslo'], at });
  pool.run(editPreferences, { remote: true, at });
  expect(pool.get(preferencesRecord, preferencesId)).toMatchObject({
    places: ['Oslo'],
    remote: true,
    titleWords: [],
  });
});

test('the hard stops show at once and keep the lists, and each edit keeps what it leaves out', () => {
  const pool = createPool(jobsClient.localChanges, jobsClient.contract);
  pool.run(editPreferences, { places: ['Oslo'], at });
  pool.run(editPreferences, { authorizedIn: ['Norway'], needsSponsorship: true, at });
  pool.run(editPreferences, { payFloor: 900_000, payCurrency: 'NOK', workplaces: ['Remote'], at });
  expect(pool.get(preferencesRecord, preferencesId)).toMatchObject({
    places: ['Oslo'],
    authorizedIn: ['Norway'],
    needsSponsorship: true,
    payFloor: 900_000,
    payCurrency: 'NOK',
    workplaces: ['Remote'],
  });
});
