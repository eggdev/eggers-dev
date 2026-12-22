import * as BoardIndex from '@repo/jobs/contract/board-index';
import * as BoardOpenings from '@repo/jobs/contract/board-openings';
import * as FitJobs from '@repo/jobs/contract/fit-jobs';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as LinkedIn from '@repo/jobs/contract/linkedin';
import * as Preferences from '@repo/jobs/contract/preferences';
import * as Sources from '@repo/jobs/contract/sources';
import * as Pulse from '@repo/jobs/contract/studio-pulse';
import * as Triage from '@repo/jobs/contract/triage-digest';
import * as Client from '@repo/sync/ui/client';
import { Effect, Stream } from 'effect';

export const { runCommand } = Client;

export const studioPulse = Client.recordValue(Pulse.studioPulseRecord, Pulse.studioPulseId);
export const boardIndex = Client.recordValue(BoardIndex.boardIndexRecord, BoardIndex.boardIndexId);
export const pull = Client.recordValue(BoardOpenings.pullRecord, BoardOpenings.pullId);
export const linkedin = Client.recordValue(LinkedIn.linkedinRecord, LinkedIn.linkedinId);
export const triageDigest = Client.recordValue(Triage.triageDigestRecord, Triage.triageDigestId);
export const modelConnected = Client.recordValue(FitJobs.fitStatusRecord, FitJobs.fitStatusId).pipe(
  Stream.map((record) => record?.connected),
);

export const preferences = Client.recordValue(Jobs.preferencesRecord, Jobs.preferencesId).pipe(
  Stream.map(Preferences.preferenceListsOf),
);

export const watchedCompanies = Stream.unwrap(
  Client.ClientSync.pipe(
    Effect.map((pool) =>
      Client.watchSnapshot(
        () =>
          pool
            .ids(Jobs.watchedCompanyRecord)
            .flatMap((id) => {
              const company = pool.get(Jobs.watchedCompanyRecord, id);
              return company ? [company] : [];
            })
            .toSorted((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id)),
        (changed) => pool.watchModel(Jobs.watchedCompanyRecord, changed),
      ),
    ),
  ),
);

export const sources = Stream.unwrap(
  Client.ClientSync.pipe(
    Effect.map((pool) =>
      Client.watchSnapshot(
        () =>
          Sources.sourceIds.map(
            (id) => pool.get(Sources.sourceRecord, id) ?? Sources.blankSource(id),
          ),
        (changed) => pool.watchModel(Sources.sourceRecord, changed),
      ),
    ),
  ),
);
