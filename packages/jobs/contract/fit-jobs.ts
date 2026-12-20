import { fitDepths } from '@repo/jobs/contract/fit-checks';
import { command } from '@repo/sync/contract/command';
import { organizationGroup } from '@repo/sync/contract/engine-groups';
import { oneOf, optional } from '@repo/sync/contract/fields';
import { job } from '@repo/sync/contract/job';
import { record } from '@repo/sync/contract/record';
import type { RowOf } from '@repo/sync/contract/record';

/** The background jobs of the fit rating. `contract/jobs.ts` lists them in the jobs contract. */

/**
 * Rates one job. `asked` is true when the owner pressed "Rate this job":
 * then a rating that cannot run says why. A rating the server starts by
 * itself does nothing when the model is not connected or the bank is empty.
 * A hard stop needs neither: it ends the rating before any model runs.
 */
export const rateJobJob = job('jobs/rate', {
  payload: {
    jobId: 'string',
    asked: 'boolean',
    requestedAt: 'string?',
    mode: optional(oneOf(...fitDepths)),
  },
});

/**
 * Rates the jobs that a pull or a source found since `since`, the freshest
 * and best title matches first, at most 25 of them and 100 in a day, two at
 * a time. A job with a rating already is left alone.
 */
export const rateNewJobsJob = job('jobs/rate-new', { payload: { since: 'string' } });

/** Checks whether the model is connected, and writes the fit status of each organization with jobs. */
export const checkModelJob = job('jobs/check-model', { payload: {} });

/** The ID of the one model status record of an organization. */
export const fitStatusId = 'fit';

/**
 * Whether the studio's model is connected, so a screen offers a rating only
 * when one can run. The server checks it every minute and at each rating.
 */
export const fitStatusRecord = record('FitStatus', {
  fields: { id: 'string', connected: 'boolean', checkedAt: 'string' },
  groups: [organizationGroup.ofScope],
});
export type FitStatus = RowOf<typeof fitStatusRecord>;

/**
 * Asks the server to rate a job against the bank, or to rate it again. It
 * waits for the server, which marks the rating as running and rates the job
 * after the commit. The model call never runs inside the command.
 */
export const rateJob = command('jobs/rate-job', {
  input: { id: 'string', at: 'now' },
  waits: 'server',
  access: 'organization',
  refuses: [],
});
