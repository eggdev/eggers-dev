import { list, optional, shape } from '@repo/sync/contract/fields';
import type { TypeOf } from '@repo/sync/contract/fields';
import { job } from '@repo/sync/contract/job';
import { route } from '@repo/sync/contract/route';

const openingFields = {
  id: 'string',
  title: 'string',
  place: 'string',
  department: 'string',
  workplace: 'string',
  postedAt: 'string',
  pay: optional('string'),
  url: 'string',
  uniqueName: 'boolean?',
  uniqueUrl: 'boolean?',
} as const;

export const boardOpeningsFields = {
  openings: list(shape(openingFields)),
  checkedAt: 'string',
} as const;

export type BoardOpenings = TypeOf<typeof boardOpeningsFields>;
export type BoardOpening = TypeOf<typeof openingFields>;

/**
 * Reads job boards and writes the postings that suit the preferences as
 * jobs. `companyId` names one watched company, or '' for each of them. The
 * daily schedule runs it with no organization, for each organization that
 * watches a company.
 */
export const pullBoardsJob = job('jobs/pull-boards', { payload: { companyId: 'string' } });

export const readBoardOpenings = route('jobs/read-board-openings', {
  method: 'GET',
  path: '/studio/boards/openings',
  body: 'none',
  says: 'The owner reads the current openings of one company from its job board.',
});
