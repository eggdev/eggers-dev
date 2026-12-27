import type { FitDepth } from '@repo/jobs/contract/fit-checks';
import * as FitJobs from '@repo/jobs/contract/fit-jobs';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as JobAlerts from '@repo/jobs/jobs/job-alerts';
import * as Fits from '@repo/jobs/repo/fits';
import type { FitRow } from '@repo/jobs/repo/rows-fits';
import type { SqlDatabase } from '@repo/sync/service/database';
import * as JobsModule from '@repo/sync/service/jobs';
import type { Outbox } from '@repo/sync/service/jobs';
import * as SystemWrite from '@repo/sync/service/system-write';
import type { Change } from '@repo/sync/types/protocol';
import { Clock, Effect } from 'effect';

/** Request metadata forwarded from `rateJobs` to disambiguate active, trimmed, and legacy runs. */
export type RateRequest = {
  readonly requestedAt?: string | undefined;
  readonly createdAt?: Date | undefined;
  readonly outboxJobId?: string | undefined;
  readonly mode?: FitDepth | undefined;
  readonly onQuickSaved?: (
    tx: SqlDatabase,
    jobId: string,
    key: string,
  ) => Effect.Effect<void, unknown, Outbox>;
};

type RecordWriter = {
  readonly transactionId: string | undefined;
  readonly data: Readonly<globalThis.Record<string, unknown>> | null;
};

function fitRequestedAtFromChanges(
  changes: ReadonlyArray<Change>,
  jobId: string,
): number | undefined {
  const match = changes.find(
    (change) =>
      change.model === Jobs.fitRecord.name &&
      change.id === jobId &&
      change.action === 'upsert' &&
      typeof change.data?.['requestedAt'] === 'string' &&
      !Number.isNaN(Date.parse(change.data['requestedAt'])),
  );
  return typeof match?.data?.['requestedAt'] === 'string'
    ? Date.parse(match.data['requestedAt'])
    : undefined;
}

function matchesFitWriter(
  writer: RecordWriter | undefined,
  currentFit: FitRow,
  matchTx: (transactionId: string) => boolean,
): boolean {
  if (!writer?.transactionId || !matchTx(writer.transactionId)) {
    return false;
  }
  const raw = writer.data?.['requestedAt'];
  return typeof raw === 'string' && Date.parse(raw) === currentFit.requestedAt.getTime();
}

function isSameJobManualRate(payload: unknown, jobId: string): boolean {
  return (
    typeof payload === 'object' &&
    payload !== null &&
    'jobId' in payload &&
    payload.jobId === jobId &&
    'asked' in payload &&
    payload.asked === true
  );
}

// The persisted jobs/rate contract still accepts manual requests without requestedAt.
// Their outbox order prevents a replay from taking ownership of a newer rating.
function resolveLegacyManualFit(
  organizationId: string,
  jobId: string,
  currentFit: FitRow | undefined,
  jobCreatedAt: Date | undefined,
  outboxJobId: string | undefined,
) {
  return Effect.gen(function* () {
    if (outboxJobId !== undefined) {
      const superseded = yield* JobsModule.hasNewerOutboxJob(
        organizationId,
        FitJobs.rateJobJob.name,
        outboxJobId,
        (payload) => isSameJobManualRate(payload, jobId),
      );
      if (superseded) {
        return { active: false, expectedRequestedAt: undefined };
      }
    }
    if (!currentFit || jobCreatedAt === undefined) {
      return;
    }
    if (jobCreatedAt.getTime() < currentFit.requestedAt.getTime()) {
      return { active: false, expectedRequestedAt: undefined };
    }
    if (currentFit.state !== 'rating') {
      if (
        (currentFit.ratedAt !== null && currentFit.ratedAt.getTime() >= jobCreatedAt.getTime()) ||
        currentFit.requestedAt.getTime() === jobCreatedAt.getTime()
      ) {
        return { active: false, expectedRequestedAt: undefined };
      }
      return;
    }
    const writer = yield* SystemWrite.findRecordWriter(organizationId, Jobs.fitRecord.name, jobId);
    if (matchesFitWriter(writer, currentFit, (tx) => tx.startsWith('system:'))) {
      return;
    }
    return { active: true, expectedRequestedAt: currentFit.requestedAt.getTime() };
  });
}

function resolveStartedAutoFit(
  organizationId: string,
  jobId: string,
  key: string,
  currentFit: FitRow | undefined,
  changes: ReadonlyArray<Change>,
) {
  return Effect.gen(function* () {
    let ownStartedAt = fitRequestedAtFromChanges(changes, jobId);
    if (ownStartedAt === undefined && currentFit?.state === 'rating') {
      const writer = yield* SystemWrite.findRecordWriter(
        organizationId,
        Jobs.fitRecord.name,
        jobId,
      );
      if (matchesFitWriter(writer, currentFit, (tx) => tx === `system:${key}:start`)) {
        ownStartedAt = currentFit.requestedAt.getTime();
      }
    }
    const ownsCurrent =
      ownStartedAt !== undefined &&
      currentFit?.state === 'rating' &&
      currentFit.requestedAt.getTime() === ownStartedAt;
    return { active: ownsCurrent, expectedRequestedAt: ownStartedAt };
  });
}

/** Resolves request ownership using committed start/end history, record provenance, and enqueue order. */
export function resolveRequestedFit(
  db: SqlDatabase,
  organizationId: string,
  jobId: string,
  key: string,
  asked: boolean,
  request?: RateRequest,
) {
  return Effect.gen(function* () {
    const ended = yield* SystemWrite.findSystemCommit(organizationId, `${key}:end`);
    if (ended.committed) {
      return { active: false, expectedRequestedAt: undefined };
    }
    const currentFit = yield* Fits.findFit(db, organizationId, jobId);
    const parsed = request?.requestedAt ? Date.parse(request.requestedAt) : Number.NaN;
    if (!Number.isNaN(parsed)) {
      const active = currentFit?.state === 'rating' && currentFit.requestedAt.getTime() === parsed;
      return { active, expectedRequestedAt: parsed };
    }
    const priorStart = yield* SystemWrite.findSystemCommit(organizationId, `${key}:start`);
    if (priorStart.committed) {
      return yield* resolveStartedAutoFit(
        organizationId,
        jobId,
        key,
        currentFit,
        priorStart.changes,
      );
    }
    if (asked) {
      const legacy = yield* resolveLegacyManualFit(
        organizationId,
        jobId,
        currentFit,
        request?.createdAt,
        request?.outboxJobId,
      );
      if (legacy) {
        return legacy;
      }
    }
    const now = yield* Clock.currentTimeMillis;
    const activeElsewhere =
      currentFit?.state === 'rating' &&
      now - currentFit.requestedAt.getTime() < JobAlerts.ratingStoppedAfter;
    const allowQuickUpgrade = request?.mode === 'deep';
    const alreadyRated =
      !asked &&
      currentFit?.state === 'rated' &&
      !(allowQuickUpgrade && currentFit.depth === 'quick');
    return { active: !activeElsewhere && !alreadyRated, expectedRequestedAt: undefined };
  });
}

/** Filters in-flight rows down to those whose start commit belongs to `keyOf` and have no end commit. */
export function ownedInFlight(
  organizationId: string,
  rows: ReadonlyArray<{ readonly id: string; readonly ratedAt: Date | null }>,
  keyOf: (id: string) => string,
) {
  return Effect.gen(function* () {
    const owned: string[] = [];
    for (const row of rows) {
      const key = keyOf(row.id);
      const started = yield* SystemWrite.findSystemCommit(organizationId, `${key}:start`);
      if (!started.committed) {
        continue;
      }
      const ended = yield* SystemWrite.findSystemCommit(organizationId, `${key}:end`);
      if (!ended.committed) {
        owned.push(row.id);
      }
    }
    return owned;
  });
}

/** Merges `primary` and `secondary` IDs without duplicates up to `cap`. */
export function uniqueOrderedIds(
  primary: ReadonlyArray<string>,
  secondary: ReadonlyArray<string>,
  cap: number,
): string[] {
  const seen = new Set(primary);
  const out = [...primary];
  for (const id of secondary) {
    if (out.length >= cap) {
      break;
    }
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}
