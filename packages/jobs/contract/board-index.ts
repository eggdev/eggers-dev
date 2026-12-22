import * as Command from '@repo/sync/contract/command';
import * as EngineGroups from '@repo/sync/contract/engine-groups';
import * as Fields from '@repo/sync/contract/fields';
import { job } from '@repo/sync/contract/job';
import * as Record from '@repo/sync/contract/record';
import type { RowOf } from '@repo/sync/contract/record';

export const boardIndexId = 'directory';

export const directoryIndexLimits = {
  boardsPerRun: 40,
  runsPerDay: 144,
  batchDelaySeconds: 10,
  cycleHours: 24,
  staleRunMinutes: 15,
} as const;

export const boardIndexProblems = ['', 'no-answer', 'unreadable'] as const;
export type BoardIndexProblem = (typeof boardIndexProblems)[number];

/** Synced progress and counts for the organization's indexed ATS board openings directory. */
export const boardIndexRecord = Record.record('BoardIndex', {
  fields: {
    id: 'string',
    running: 'boolean',
    indexedBoards: 'integer',
    totalBoards: 'integer',
    totalOpenings: 'integer',
    sweOpenings: 'integer',
    lastRunAt: 'string',
    cycleStartedAt: 'string',
    cycleFinishedAt: 'string',
    problem: Fields.oneOf(...boardIndexProblems),
  },
  groups: [EngineGroups.organizationGroup.ofScope],
});
export type BoardIndex = RowOf<typeof boardIndexRecord>;

/** Starts or refreshes the server's batched index across all supported directory ATS boards. */
export const indexDirectory = Command.command('jobs/index-directory', {
  input: { at: 'now' },
  waits: 'server',
  access: 'organization',
  refuses: [],
});

/** Indexes the next batch of directory ATS boards into `jobs_board_openings` and `jobs_board_summaries`. */
export const indexDirectoryBoardsJob = job('jobs/index-directory', {
  payload: { force: Fields.optional('boolean') },
});
