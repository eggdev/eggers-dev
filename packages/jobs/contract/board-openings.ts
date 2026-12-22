import * as Command from '@repo/sync/contract/command';
import * as EngineGroups from '@repo/sync/contract/engine-groups';
import * as Fields from '@repo/sync/contract/fields';
import type { TypeOf } from '@repo/sync/contract/fields';
import { job } from '@repo/sync/contract/job';
import * as Record from '@repo/sync/contract/record';
import type { RowOf } from '@repo/sync/contract/record';
import { route } from '@repo/sync/contract/route';

const openingFields = {
  id: 'string',
  title: 'string',
  place: 'string',
  department: 'string',
  workplace: 'string',
  postedAt: 'string',
  pay: Fields.optional('string'),
  url: 'string',
  uniqueName: 'boolean?',
  uniqueUrl: 'boolean?',
} as const;

export const boardOpeningsFields = {
  openings: Fields.list(Fields.shape(openingFields)),
  checkedAt: 'string',
} as const;

export type BoardOpenings = TypeOf<typeof boardOpeningsFields>;
export type BoardOpening = TypeOf<typeof openingFields>;

/** The ID of the one pull record of an organization. */
export const pullId = 'pull';

/**
 * The state of the pull of job boards. `running` is true from the moment a
 * pull is asked for until it has read each board. `startedAt` and
 * `finishedAt` are '' before the first pull. A company whose `lastReadAt`
 * is before `startedAt` is still waiting while a pull runs.
 */
export const pullRecord = Record.record('JobPull', {
  fields: {
    id: 'string',
    running: 'boolean',
    startedAt: 'string',
    finishedAt: 'string',
  },
  groups: [EngineGroups.organizationGroup.ofScope],
});
export type Pull = RowOf<typeof pullRecord>;

/**
 * Asks the server to read the board of each watched company now. It waits
 * for the server, so the screen shows the pull as running only once it is.
 * A pull that runs already is not started twice.
 */
export const pullNow = Command.command('jobs/pull-now', {
  input: { at: 'now' },
  waits: 'server',
  access: 'organization',
  refuses: [],
});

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
