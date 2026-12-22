import { expect, test } from 'bun:test';

import * as Jobs from '@repo/jobs/contract/jobs';
import { jobsClient } from '@repo/jobs/runtime/client';
import * as Pool from '@repo/sync/runtime/pool';

const at = '2026-11-21T12:00:00.000Z';

test('watched companies and preferences update locally while jobs wait for the server', () => {
  const pool = Pool.createPool(jobsClient.localChanges, jobsClient.contract);
  const companyId = 'company';
  pool.run(Jobs.addCompany, {
    id: companyId,
    name: 'Fernwick',
    boardUrl: 'https://job-boards.greenhouse.io/fernwick',
    at,
  });
  const company = pool.get(Jobs.watchedCompanyRecord, companyId);
  expect(company).toMatchObject({ name: 'Fernwick', lastReadAt: '', lastProblem: '' });

  pool.run(Jobs.editCompany, { id: companyId, boardUrl: 'https://jobs.lever.co/fernwick', at });
  expect(pool.get(Jobs.watchedCompanyRecord, companyId)?.boardUrl).toBe(
    'https://jobs.lever.co/fernwick',
  );

  const linked = 'job';
  pool.run(Jobs.addJob, { id: linked, url: 'https://jobs.lever.co/fernwick/abc', read: true, at });
  pool.run(Jobs.setStage, { id: linked, stage: 'Applied', at });
  pool.run(Jobs.deleteJob, { id: linked });
  expect(pool.get(Jobs.jobRecord, linked)).toBeUndefined();
  expect(pool.queue().map((entry) => entry.command)).toEqual([
    Jobs.addCompany.name,
    Jobs.editCompany.name,
    Jobs.addJob.name,
    Jobs.setStage.name,
    Jobs.deleteJob.name,
  ]);

  pool.run(Jobs.editPreferences, { places: ['Oslo'], at });
  pool.run(Jobs.editPreferences, { remote: true, at });
  expect(pool.get(Jobs.preferencesRecord, Jobs.preferencesId)).toMatchObject({
    places: ['Oslo'],
    remote: true,
    titleWords: [],
  });
});

test('the hard stops show at once and keep the lists, and each edit keeps what it leaves out', () => {
  const pool = Pool.createPool(jobsClient.localChanges, jobsClient.contract);
  pool.run(Jobs.editPreferences, { places: ['Oslo'], at });
  pool.run(Jobs.editPreferences, { authorizedIn: ['Norway'], needsSponsorship: true, at });
  pool.run(Jobs.editPreferences, {
    payFloor: 900_000,
    payCurrency: 'NOK',
    workplaces: ['Remote'],
    at,
  });
  expect(pool.get(Jobs.preferencesRecord, Jobs.preferencesId)).toMatchObject({
    places: ['Oslo'],
    authorizedIn: ['Norway'],
    needsSponsorship: true,
    payFloor: 900_000,
    payCurrency: 'NOK',
    workplaces: ['Remote'],
  });
});
