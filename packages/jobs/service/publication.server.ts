import * as Pulse from '@repo/jobs/contract/studio-pulse';
import * as Server from '@repo/sync/commands/server-change.server';
import * as ChangeModule from '@repo/sync/contract/change';
import type { CommandDeclaration, Waits } from '@repo/sync/contract/command';
import * as ContractFields from '@repo/sync/contract/fields';
import type { Fields, TypeOf } from '@repo/sync/contract/fields';
import * as SyncDb from '@repo/sync/service/database';
import type { JobContext } from '@repo/sync/service/jobs';
import * as System from '@repo/sync/service/system-write';
import type { TransactionService } from '@repo/sync/service/transaction-safe';
import type { Change } from '@repo/sync/types/protocol';
import { Clock, Effect } from 'effect';

function publish<E, R>(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  writing: Effect.Effect<ReadonlyArray<Change>, E, R>,
) {
  return Effect.gen(function* () {
    const changes = yield* writing;
    const models = new Set(changes.map((change) => change.model));
    const jobs =
      models.has('Job') ||
      models.has('Fit') ||
      models.has('InterviewPrep') ||
      models.has('JobContact');
    const companies =
      models.has('WatchedCompany') ||
      models.has('CompanyApplyGuide') ||
      jobs ||
      models.has('BoardSummary');
    const resumes = models.has('Resume');
    const boards = models.has('BoardSummary') || models.has('BoardIndex');
    if (!jobs && !companies && !resumes && !boards) {
      return changes;
    }
    const rows = yield* db.unsafe<{ data: string | null }>(
      `SELECT data FROM sync_records
       WHERE organization_id = ? AND model = 'StudioPulse' AND record_id = ? AND deleted = 0`,
      [organizationId, Pulse.studioPulseId],
    );
    const previous = SyncDb.fromJson(
      rows[0]?.data ?? {},
      ContractFields.shape({
        jobsRev: 'integer?',
        companiesRev: 'integer?',
        resumesRev: 'integer?',
        boardsRev: 'integer?',
      }),
    );
    const millis = yield* Clock.currentTimeMillis;
    const pulse = ChangeModule.upsertChange(
      Pulse.studioPulseRecord,
      {
        id: Pulse.studioPulseId,
        jobsRev: (previous.jobsRev ?? 0) + Number(jobs),
        companiesRev: (previous.companiesRev ?? 0) + Number(companies),
        resumesRev: (previous.resumesRev ?? 0) + Number(resumes),
        boardsRev: (previous.boardsRev ?? 0) + Number(boards),
        updatedAt: new Date(millis).toISOString(),
      },
      { organizationId },
    );
    return [...changes, pulse];
  });
}

export function commitAsSystem<E, R>(
  organizationId: string,
  key: string,
  write: (db: SyncDb.SqlDatabase) => Effect.Effect<ReadonlyArray<Change>, E, R>,
) {
  return System.commitAsSystem(organizationId, key, (db) => publish(db, organizationId, write(db)));
}

/** Use the job runner's commit key while publishing the same query invalidation. */
export function jobCommit(
  organizationId: string,
  commit: JobContext['commit'],
): JobContext['commit'] {
  return (write) => commit((db) => publish(db, organizationId, write(db)));
}

export function serverChange<
  const Name extends string,
  const F extends Fields,
  const Refusal extends string,
  R extends TransactionService = never,
>(
  declared: CommandDeclaration<Name, F, Waits, 'organization', Refusal>,
  definition: {
    readonly run: (
      input: TypeOf<F>,
      context: Server.RunContext<Refusal>,
    ) => Effect.Effect<ReadonlyArray<Change>, unknown, R>;
  },
) {
  return Server.serverChange(declared, {
    run: (input, context) =>
      publish(context.db, context.actor.organizationId, definition.run(input, context)),
  });
}
