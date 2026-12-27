import * as Actor from '@repo/identity/testing/actor';
import { editPreferencesServer } from '@repo/jobs/commands/edit-preferences.server';
import type { SourceId } from '@repo/jobs/contract/sources';
import * as Jobs from '@repo/jobs/repo/jobs';
import * as RowsBoards from '@repo/jobs/repo/rows-boards';
import * as Sources from '@repo/jobs/repo/sources';
import * as Sql from '@repo/jobs/repo/sql';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import * as Database2 from '@repo/sync/service/database';
import * as EventLog2 from '@repo/sync/service/event-log';
import type { RunnableJob } from '@repo/sync/service/jobs';
import { Effect } from 'effect';

/*
 * What the tests of the discovery sources share: a command run as the sync
 * server runs it, one run of a source's job, and the stored jobs and source.
 */

export const org = Actor.testActor.organizationId;

let stamp = 0;

/** A new time for a command's `at`, each one later than the last. */
export const nextAt = () => new Date(Date.UTC(2026, 10, 21, 12, 0, stamp++)).toISOString();

/** Runs a command the way the sync server does: its server change inside a commit. */
export function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog2.EventLog;
    yield* log.commit(org, `test:${stamp++}`, (tx) =>
      change.run(input, { db: tx, actor: Actor.testActor }),
    );
  });
}

/** Runs a command with a fresh default `at` timestamp unless `input` overrides it. */
export function actAt<R>(change: ServerChange<R>, input: object) {
  return act(change, { at: nextAt(), ...input });
}

/** One run of a job, as the job runner starts a scheduled one: with no organization. */
export function runOnce<R>(job: RunnableJob<R>, jobId = `test-run:${stamp++}`) {
  return job.execute(
    {},
    {
      jobId,
      organizationId: null,
      attempt: 1,
      commit: () => Effect.die(new Error('A scheduled job commits through commitAsSystem.')),
    },
  );
}

/** Sets the title words, and the other lists when given. */
export const prefer = (lists: object) => act(editPreferencesServer, { ...lists, at: nextAt() });

/** The jobs, the companies and the pull of the organization. */
export const stored = Effect.gen(function* () {
  return yield* Jobs.readJobs(yield* Database2.Database, org);
});

/** The stored row of a source. */
export const sourceRow = (id: SourceId) =>
  Effect.gen(function* () {
    return yield* Sources.findSource(yield* Database2.Database, org, id, new Date());
  });

/** Every screening cache row for an organization. */
export function readScreened(db: Database2.SqlDatabase, organizationId: string) {
  return Sql.rows(
    db,
    RowsBoards.decodeScreenedRow,
    'SELECT * FROM jobs_screened WHERE organization_id = ?',
    [organizationId],
  );
}
