import { fitRecord, fitStatusId } from '@repo/jobs/contract/jobs';
import {
  reconcilePromptAlerts,
  scrubListingWithAlerts,
  unboundedJobFitAlerts,
} from '@repo/jobs/contract/prompt-guard';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import {
  deleteFitRow,
  findFit,
  findFitStatus,
  fitChange,
  fitRemoval,
  fitStatusChange,
  saveFit,
  saveFitStatus,
} from '@repo/jobs/repo/fits';
import { findJob, jobChange, saveJob } from '@repo/jobs/repo/jobs';
import type { FitRow, JobRow } from '@repo/jobs/repo/schema';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import {
  commitAsSystem,
  findRecordWriter,
  findSystemCommit,
} from '@repo/sync/service/system-write';
import type { Change } from '@repo/sync/types/protocol';
import { Clock, Effect } from 'effect';

/** Revision snapshot used to prevent stale workers from resurrecting cleared alerts. */
export type ListingSnapshot = {
  readonly title: string;
  readonly company: string;
  readonly posting: string;
};

const matchesListingRevision = (job: JobRow, expected?: ListingSnapshot): boolean =>
  !expected ||
  (job.title === expected.title &&
    job.company === expected.company &&
    job.posting === expected.posting);

/**
 * Whether a listing leaves no usable text after scrubbing prompt injections,
 * either because every line was scrubbed or because stealth HTML/Unicode extraction
 * emptied the posting while leaving an ingestion-owned stealth alert.
 */
export const isAllInjectionPosting = (
  job: Pick<JobRow, 'title' | 'company' | 'posting' | 'promptAlerts'>,
): boolean => {
  const alerts = unboundedJobFitAlerts(job);
  if (job.posting.trim() !== '') {
    return scrubListingWithAlerts(job, alerts).posting.trim() === '';
  }
  return alerts.some((alert) => alert.kind === 'hidden-html' || alert.kind === 'hidden-unicode');
};

/** How long a rating run may stay `rating` before a replacement rating may start. */
export const ratingStoppedAfter = 5 * 60 * 1000;

/**
 * Reconciles current job alerts with non-stealth worker detections only when
 * `expectedListing` still matches the stored row. Ingestion owns stealth HTML
 * and Unicode alerts exclusively so stale rating/resume workers cannot restore them.
 */
export function syncJobAlerts(
  tx: DrizzleDatabase,
  job: JobRow,
  workerAlerts: ReadonlyArray<PromptAlert>,
  expectedListing?: ListingSnapshot,
) {
  return Effect.gen(function* () {
    const liveWorkerAlerts = matchesListingRevision(job, expectedListing)
      ? workerAlerts.filter(
          (alert) => alert.kind !== 'hidden-html' && alert.kind !== 'hidden-unicode',
        )
      : [];
    const next = reconcilePromptAlerts([...job.promptAlerts, ...liveWorkerAlerts], job);
    if (JSON.stringify(job.promptAlerts) === JSON.stringify(next)) {
      return { job, changes: [] as const };
    }
    const saved = yield* saveJob(tx, { ...job, promptAlerts: [...next] });
    return { job: saved, changes: [jobChange(saved)] as const };
  });
}

/**
 * Releases a stranded `'rating'` row only when owned by `expectedRequestedAt` and the
 * listing changed mid-flight: first ratings delete their blank placeholder so the UI stays
 * retryable, while re-ratings restore `state: 'rated'` with the previous score.
 */
function releaseStrandedFit(
  tx: DrizzleDatabase,
  organizationId: string,
  jobId: string,
  expectedRequestedAt?: number,
) {
  return Effect.gen(function* () {
    const existing = yield* findFit(tx, organizationId, jobId);
    if (
      existing?.state !== 'rating' ||
      expectedRequestedAt === undefined ||
      existing.requestedAt.getTime() !== expectedRequestedAt
    ) {
      return [];
    }
    if (existing.ratedAt === null) {
      const deleted = yield* deleteFitRow(tx, organizationId, jobId);
      return deleted.map(fitRemoval);
    }
    const restored = yield* saveFit(tx, { ...existing, state: 'rated' });
    return [fitChange(restored)];
  });
}

function fitRequestedAtFromChanges(
  changes: ReadonlyArray<Change>,
  jobId: string,
): number | undefined {
  for (const change of changes) {
    if (change.model !== fitRecord.name || change.id !== jobId || change.action !== 'upsert') {
      continue;
    }
    const raw = change.data?.requestedAt;
    if (typeof raw === 'string') {
      const parsed = Date.parse(raw);
      if (!Number.isNaN(parsed)) {
        return parsed;
      }
    }
  }
  return undefined;
}

/** Claims a per-job start slot only when no active rating or prior auto-rating owns the fit row. */
export function claimAutoRating(
  organizationId: string,
  jobId: string,
  key: string,
  asked: boolean,
  expectedListing: ListingSnapshot,
  makeBlankFit: (organizationId: string, id: string, at: Date) => FitRow,
) {
  return Effect.gen(function* () {
    let startedAt: number | undefined;
    yield* commitAsSystem(organizationId, `${key}:start`, (tx) =>
      Effect.gen(function* () {
        const currentJob = yield* findJob(tx, organizationId, jobId);
        if (!currentJob || !matchesListingRevision(currentJob, expectedListing)) {
          return [];
        }
        const at = new Date(yield* Clock.currentTimeMillis);
        const existing = yield* findFit(tx, organizationId, jobId);
        if (
          (existing?.state === 'rating' &&
            at.getTime() - existing.requestedAt.getTime() < ratingStoppedAfter) ||
          (!asked && existing?.state === 'rated')
        ) {
          return [];
        }
        const { changes: jobChanges } = yield* syncJobAlerts(tx, currentJob, [], expectedListing);
        const saved = yield* saveFit(tx, {
          ...(existing ?? makeBlankFit(organizationId, jobId, at)),
          state: 'rating',
          problem: '',
          requestedAt: at,
        });
        startedAt = saved.requestedAt.getTime();
        return [...jobChanges, fitChange(saved)];
      }),
    );
    return startedAt === undefined
      ? { claimed: false as const }
      : { claimed: true as const, requestedAt: startedAt };
  });
}

function isSystemRatingFit(
  writer:
    | {
        readonly transactionId: string | undefined;
        readonly data: Readonly<Record<string, unknown>> | null;
      }
    | undefined,
  currentFit: FitRow,
): boolean {
  if (!writer?.transactionId?.startsWith('system:')) {
    return false;
  }
  const raw = writer.data?.requestedAt;
  return typeof raw === 'string' && Date.parse(raw) === currentFit.requestedAt.getTime();
}

function resolveLegacyManualFit(
  organizationId: string,
  jobId: string,
  currentFit: FitRow | undefined,
  jobCreatedAt: Date | undefined,
) {
  return Effect.gen(function* () {
    if (!currentFit || jobCreatedAt === undefined) {
      return;
    }
    if (jobCreatedAt.getTime() < currentFit.requestedAt.getTime()) {
      return { active: false, expectedRequestedAt: undefined };
    }
    if (currentFit.state !== 'rating') {
      return;
    }
    const writer = yield* findRecordWriter(organizationId, fitRecord.name, jobId);
    if (isSystemRatingFit(writer, currentFit)) {
      return;
    }
    return { active: true, expectedRequestedAt: currentFit.requestedAt.getTime() };
  });
}

/** Resolves request ownership using committed start/end history without adopting foreign rows. */
export function resolveRequestedFit(
  db: DrizzleDatabase,
  organizationId: string,
  jobId: string,
  key: string,
  asked: boolean,
  requestedAt?: string,
  jobCreatedAt?: Date,
) {
  return Effect.gen(function* () {
    const ended = yield* findSystemCommit(organizationId, `${key}:end`);
    if (ended.committed) {
      return { active: false, expectedRequestedAt: undefined };
    }
    const currentFit = yield* findFit(db, organizationId, jobId);
    const parsed = requestedAt ? Date.parse(requestedAt) : Number.NaN;
    if (!Number.isNaN(parsed)) {
      const active = currentFit?.state === 'rating' && currentFit.requestedAt.getTime() === parsed;
      return { active, expectedRequestedAt: parsed };
    }
    const priorStart = yield* findSystemCommit(organizationId, `${key}:start`);
    if (priorStart.committed) {
      const ownStartedAt = fitRequestedAtFromChanges(priorStart.changes, jobId);
      const ownsCurrent =
        ownStartedAt !== undefined &&
        currentFit?.state === 'rating' &&
        currentFit.requestedAt.getTime() === ownStartedAt;
      return { active: ownsCurrent, expectedRequestedAt: ownStartedAt };
    }
    if (asked) {
      const legacy = yield* resolveLegacyManualFit(organizationId, jobId, currentFit, jobCreatedAt);
      if (legacy) {
        return legacy;
      }
    }
    const now = yield* Clock.currentTimeMillis;
    const activeElsewhere =
      currentFit?.state === 'rating' && now - currentFit.requestedAt.getTime() < ratingStoppedAfter;
    const alreadyRated = !asked && currentFit?.state === 'rated';
    return { active: !activeElsewhere && !alreadyRated, expectedRequestedAt: undefined };
  });
}

/** Releases an automatic run's own `'rating'` row when a retry hits a non-rating problem. */
export function releaseAutoProblem(
  organizationId: string,
  jobId: string,
  key: string,
  expectedListing: ListingSnapshot,
  expectedRequestedAt: number,
) {
  return commitAsSystem(organizationId, key, (tx) =>
    Effect.gen(function* () {
      const currentJob = yield* findJob(tx, organizationId, jobId);
      if (!currentJob) {
        return [];
      }
      const { changes: jobChanges } = matchesListingRevision(currentJob, expectedListing)
        ? yield* syncJobAlerts(tx, currentJob, [], expectedListing)
        : { changes: [] as const };
      const released = yield* releaseStrandedFit(tx, organizationId, jobId, expectedRequestedAt);
      return [...jobChanges, ...released];
    }),
  );
}

/** Commits a fit outcome only if the listing still matches and the request still owns the fit row. */
export function commitFitOutcome<E, R>(
  organizationId: string,
  jobId: string,
  key: string,
  asked: boolean,
  makeRow: (base: FitRow, at: Date) => FitRow,
  alerts: ReadonlyArray<PromptAlert>,
  expectedListing: ListingSnapshot | undefined,
  expectedRequestedAt: number | undefined,
  makeBlankFit: (organizationId: string, id: string, at: Date) => FitRow,
  afterSave: (tx: DrizzleDatabase, job: JobRow) => Effect.Effect<ReadonlyArray<Change>, E, R>,
) {
  return commitAsSystem(organizationId, key, (tx) =>
    Effect.gen(function* () {
      const currentJob = yield* findJob(tx, organizationId, jobId);
      if (!currentJob) {
        return [];
      }
      if (!matchesListingRevision(currentJob, expectedListing)) {
        return yield* releaseStrandedFit(tx, organizationId, jobId, expectedRequestedAt);
      }
      const existing = yield* findFit(tx, organizationId, jobId);
      const at = new Date(yield* Clock.currentTimeMillis);
      if (expectedRequestedAt !== undefined) {
        if (
          existing?.state !== 'rating' ||
          existing.requestedAt.getTime() !== expectedRequestedAt
        ) {
          return [];
        }
      } else if (
        (existing?.state === 'rating' &&
          at.getTime() - existing.requestedAt.getTime() < ratingStoppedAfter) ||
        (!asked && existing?.state === 'rated')
      ) {
        return [];
      }
      const { job: savedJob, changes: jobChanges } = yield* syncJobAlerts(
        tx,
        currentJob,
        alerts,
        expectedListing,
      );
      const base = existing ?? makeBlankFit(organizationId, jobId, at);
      const change = fitChange(yield* saveFit(tx, makeRow(base, at)));
      const extra = yield* afterSave(tx, savedJob);
      return [...jobChanges, change, ...extra];
    }),
  );
}

/** Writes whether the model is connected, when the stored status says otherwise. */
export function writeFitStatus(organizationId: string, connected: boolean, key: string) {
  return commitAsSystem(organizationId, key, (tx) =>
    Effect.gen(function* () {
      const current = yield* findFitStatus(tx, organizationId);
      if (current?.connected === connected) {
        return [];
      }
      const row = {
        id: fitStatusId,
        organizationId,
        connected,
        checkedAt: new Date(yield* Clock.currentTimeMillis),
      };
      return [fitStatusChange(yield* saveFitStatus(tx, row))];
    }),
  );
}

/** Persists non-stealth worker alerts for a job in its own system commit when needed. */
export function commitJobAlerts(
  organizationId: string,
  jobId: string,
  workerAlerts: ReadonlyArray<PromptAlert>,
  key: string,
  expectedListing?: ListingSnapshot,
) {
  return commitAsSystem(organizationId, key, (tx) =>
    Effect.gen(function* () {
      const current = yield* findJob(tx, organizationId, jobId);
      if (!current) {
        return [];
      }
      const { changes } = yield* syncJobAlerts(tx, current, workerAlerts, expectedListing);
      return [...changes];
    }),
  );
}
