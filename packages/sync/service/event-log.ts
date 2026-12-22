import type { Contract } from '@repo/sync/contract/define';
import * as Fields from '@repo/sync/contract/fields';
import type { RecordDeclaration } from '@repo/sync/contract/record';
import * as Events from '@repo/sync/repo/events';
import * as JobsRepo from '@repo/sync/repo/jobs';
import { liveRecords } from '@repo/sync/repo/records';
import type { RecordCursor } from '@repo/sync/repo/records';
import * as Trim from '@repo/sync/repo/trim';
import * as Database2 from '@repo/sync/service/database';
import type { SqlDatabase } from '@repo/sync/service/database';
import { liveDeltas } from '@repo/sync/service/live';
import { seenDelta } from '@repo/sync/service/visible';
import * as Wake2 from '@repo/sync/service/wake';
import type { Change, Delta } from '@repo/sync/types/protocol';
import { Context, Effect, Layer, Option, Schedule, Stream } from 'effect';
import type { Duration, PubSub, Scope } from 'effect';

const rowsPerPage = 1000;
const rereadInterval = '30 seconds';

type Commit = <E, R>(
  organizationId: string,
  transactionId: string,
  write: (db: SqlDatabase) => Effect.Effect<ReadonlyArray<Change>, E, R>,
) => Effect.Effect<number, unknown, R>;

export type BacklogPage = { readonly deltas: ReadonlyArray<Delta>; readonly last: number };
export type SnapshotPage = { readonly deltas: ReadonlyArray<Delta>; readonly more: boolean };

export class EventLog extends Context.Service<
  EventLog,
  {
    readonly commit: Commit;
    readonly head: (organizationId: string) => Effect.Effect<number, unknown>;
    readonly oldest: (organizationId: string) => Effect.Effect<number, unknown>;
    readonly backlog: (
      organizationId: string,
      lastSyncId: number,
      groups: ReadonlySet<string>,
    ) => Stream.Stream<BacklogPage, unknown>;
    readonly snapshot: (
      organizationId: string,
      group: string,
      skip?: ReadonlySet<string>,
    ) => Stream.Stream<SnapshotPage, unknown>;
    readonly subscribe: (
      organizationId: string,
    ) => Effect.Effect<PubSub.Subscription<Delta>, unknown, Scope.Scope>;
  }
>()('sync/EventLog') {}

function checkGroups(changes: ReadonlyArray<Change>) {
  const missing = changes.find((change) => change.groups.length === 0);
  return missing
    ? Effect.die(
        new Error(
          `The change of ${missing.model} ${missing.id} has no sync groups. Build it with upsertChange or deleteChange from @repo/sync/contract/change.`,
        ),
      )
    : Effect.void;
}

function checkRecords(
  declared: ReadonlyMap<string, RecordDeclaration>,
  changes: ReadonlyArray<Change>,
) {
  for (const change of changes) {
    const model = declared.get(change.model);
    if (!model) {
      return Effect.die(
        new Error(
          `The change of ${change.model} ${change.id} names a model that no contract declares.`,
        ),
      );
    }
    const extra = model.undeclared(change.data);
    if (extra.length > 0) {
      return Effect.die(
        new Error(
          `The change of ${change.model} ${change.id} carries ${extra.join(', ')}, which its record does not declare.`,
        ),
      );
    }
    if (change.action === 'upsert' && !model.is(change.data)) {
      const named =
        change.data === null
          ? 'It has no data.'
          : `These fields do not fit: ${Fields.unfitting(model.fields, change.data).join(', ')}.`;
      return Effect.die(
        new Error(
          `The upsert of ${change.model} ${change.id} does not match the fields of its record. ${named}`,
        ),
      );
    }
  }
  return Effect.void;
}

/**
 * Keeps only changes for declared models whose groups match at least one
 * prefix declared by the current contract. This prevents upgraded databases
 * from ever streaming old `org:<id>` rows for models moved to server-only
 * groups (`jobs-server:<id>`), and drops legacy removed models (like `notes`).
 */
function declaredPart(
  declared: ReadonlyMap<string, RecordDeclaration>,
  allowsOrgGroup: ReadonlyMap<string, boolean>,
  delta: Delta,
): Delta | undefined {
  const changes = delta.changes.flatMap((change): ReadonlyArray<Change> => {
    if (!declared.has(change.model)) {
      return [];
    }
    if (allowsOrgGroup.get(change.model)) {
      return [change];
    }
    const groups = change.groups.filter((group) => !group.startsWith('org:'));
    return groups.length > 0 ? [{ ...change, groups }] : [];
  });
  if (changes.length === delta.changes.length && changes.every((c, i) => c === delta.changes[i])) {
    return delta;
  }
  return changes.length > 0 ? { ...delta, changes } : undefined;
}

export function eventLog(
  contracts: ReadonlyArray<Contract>,
  options: {
    readonly pageSize?: number | undefined;
    readonly rereadEvery?: Duration.Input | 'never' | undefined;
    readonly committed?: Effect.Effect<void> | undefined;
  } = {},
) {
  const rereadEvery = options.rereadEvery ?? rereadInterval;
  const committed = options.committed ?? Effect.void;
  const pageSize = options.pageSize ?? rowsPerPage;
  const records = contracts.flatMap((contract) => contract.records);
  const declared = new Map(
    records.map((model): [string, RecordDeclaration] => [model.name, model]),
  );
  const allowsOrgGroup = new Map(
    records.map((model): [string, boolean] => [
      model.name,
      model.groups.some((ref) => ref.prefix === 'org'),
    ]),
  );
  const allDeclaredModels = [...declared.keys()];
  const orgDeclaredModels = records
    .filter((model) => allowsOrgGroup.get(model.name))
    .map((model) => model.name);

  return Layer.effect(EventLog)(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      const wake = yield* Wake2.Wake;
      const live = yield* liveDeltas(db, pageSize);
      yield* Stream.runForEach(wake.signals, (signal) => {
        if (signal.kind === 'commit') {
          return live.wake(signal.organizationId);
        }
        return signal.kind === 'listening' ? live.wakeAll : Effect.void;
      }).pipe(Effect.forkScoped);
      if (rereadEvery !== 'never') {
        yield* live.reread.pipe(Effect.repeat(Schedule.spaced(rereadEvery)), Effect.forkScoped);
      }

      const commit: Commit = (organizationId, transactionId, write) =>
        Effect.gen(function* () {
          const result = yield* db.withTransaction(
            Effect.gen(function* () {
              const known = yield* Events.findTransaction(db, organizationId, transactionId);
              if (known !== undefined) {
                const syncId = known < 0 ? yield* Events.headOf(db, organizationId) : known;
                return { syncId, appended: false, enqueued: false };
              }
              const tracker: JobsRepo.OutboxTracker = { attempted: 0, inserted: 0 };
              const jobsBefore = yield* JobsRepo.jobCount(db);
              const changes = yield* write(db).pipe(
                Effect.provideService(JobsRepo.CurrentOutboxTracker, tracker),
              );
              const jobsAfter = yield* JobsRepo.jobCount(db);
              const inserted = tracker.inserted > 0 || jobsAfter > jobsBefore;
              const attempted = tracker.attempted > 0 || inserted;
              // Do not append empty no-op events or wake/close asleep sockets.
              // When an outbox-only command attempted to enqueue work (including
              // a coalesced conflict), persist its transaction ID for idempotency
              // and arm `committed` only when a new job row was inserted.
              if (changes.length === 0) {
                const head = yield* Events.headOf(db, organizationId);
                if (attempted) {
                  yield* Events.recordEmptyTransaction(db, organizationId, transactionId);
                }
                return { syncId: head, appended: false, enqueued: inserted };
              }
              yield* checkGroups(changes);
              yield* checkRecords(declared, changes);
              const stored = yield* Events.appendEvent(db, organizationId, transactionId, changes);
              yield* wake.sendOnCommit(db, { kind: 'commit', organizationId });
              return { syncId: stored.syncId, appended: true, enqueued: inserted };
            }),
          );
          if (result.appended) {
            yield* live.wake(organizationId);
            yield* committed;
          } else if (result.enqueued) {
            yield* committed;
          }
          return result.syncId;
        });

      return {
        commit,
        head: (organizationId: string) => Events.headOf(db, organizationId),
        oldest: (organizationId: string) => Trim.oldestOf(db, organizationId),
        backlog: (organizationId, after, groups) =>
          Stream.paginate(after, (cursor) =>
            Events.eventsAfter(db, organizationId, cursor, groups, pageSize).pipe(
              Effect.map((page) => {
                const last = page.last ?? cursor;
                const deltas = page.deltas.flatMap((delta) => {
                  const kept = declaredPart(declared, allowsOrgGroup, delta);
                  return (kept && seenDelta(kept, groups)) ?? [];
                });
                const next: BacklogPage = { deltas, last };
                return [[next], page.full ? Option.some(last) : Option.none()] as const;
              }),
            ),
          ),
        snapshot: (organizationId, group, skip = new Set()) =>
          Stream.paginate<RecordCursor | undefined, SnapshotPage, unknown, never>(
            undefined,
            (cursor) =>
              liveRecords(
                db,
                organizationId,
                group,
                skip,
                cursor,
                pageSize,
                group.startsWith('org:') ? orgDeclaredModels : allDeclaredModels,
              ).pipe(
                Effect.map((page) => {
                  const deltas = page.deltas.flatMap(
                    (delta) => declaredPart(declared, allowsOrgGroup, delta) ?? [],
                  );
                  const next: SnapshotPage = { deltas, more: page.full };
                  return [[next], page.full ? Option.some(page.last) : Option.none()] as const;
                }),
              ),
          ),
        subscribe: live.subscribe,
      };
    }),
  );
}
