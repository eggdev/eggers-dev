import * as PublicReferences from '@repo/references/contract/public-references';
import type {
  IntroRequestStatus,
  IntroRequestStatusFilter,
} from '@repo/references/contract/public-references';
import * as Contract from '@repo/references/contract/references';
import type { IntroductionRequest } from '@repo/references/contract/references';
import type { IntroRequestRow } from '@repo/references/repo/schema';
import type { IntroRequestSummary } from '@repo/references/types/intro-requests';
import * as Change from '@repo/sync/contract/change';
import * as SyncDb from '@repo/sync/service/database';
import { Effect } from 'effect';
import { SecureRandom } from 'effect/crypto';

/** Bounded retention for queued requests per organization in Durable Object SQLite. */
const maxStoredRequests = 500;
const defaultLimit = 25;
const maxLimit = 100;

type RawIntroRow = {
  readonly organization_id: string;
  readonly id: string;
  readonly reference_id: string;
  readonly requester_name: string;
  readonly requester_email: string;
  readonly requester_company_role: string;
  readonly context_message: string;
  readonly status: string;
  readonly created_at: number;
  readonly updated_at: number;
};

type SummaryRow = {
  readonly total: number | null;
  readonly pending: number | null;
  readonly approved: number | null;
  readonly sent: number | null;
  readonly declined: number | null;
};

function decodeStatus(raw: string): IntroRequestStatus {
  return PublicReferences.introRequestStatuses.find((value) => value === raw) ?? 'pending';
}

function decodeIntroRow(raw: RawIntroRow): IntroRequestRow {
  return {
    organizationId: String(raw.organization_id),
    id: String(raw.id),
    referenceId: String(raw.reference_id),
    requesterName: String(raw.requester_name),
    requesterEmail: String(raw.requester_email),
    requesterCompanyRole: String(raw.requester_company_role),
    contextMessage: String(raw.context_message),
    status: decodeStatus(String(raw.status)),
    createdAt: new Date(SyncDb.asNumber(raw.created_at)),
    updatedAt: new Date(SyncDb.asNumber(raw.updated_at)),
  };
}

function toIntroRecord(row: IntroRequestRow): IntroductionRequest {
  return {
    id: row.id,
    referenceId: row.referenceId,
    requesterName: row.requesterName,
    requesterEmail: row.requesterEmail,
    requesterCompanyRole: row.requesterCompanyRole,
    contextMessage: row.contextMessage,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toIntroChange(row: IntroRequestRow) {
  return Change.upsertChange(Contract.introductionRequestRecord, toIntroRecord(row), {
    organizationId: row.organizationId,
  });
}

export type NewIntroRequest = {
  readonly id?: string | undefined;
  readonly organizationId: string;
  readonly referenceId: string;
  readonly requesterName: string;
  readonly requesterEmail: string;
  readonly requesterCompanyRole: string;
  readonly contextMessage: string;
  readonly createdAt: Date;
};

/**
 * Inserts a new `pending` introduction request and prunes resolved rows beyond
 * `maxStoredRequests` so Durable Object SQLite stays bounded without dropping pending items.
 */
export function createIntroRequest(db: SyncDb.SqlDatabase, input: NewIntroRequest) {
  const id = input.id ?? SecureRandom.uuidV4Unsafe();
  const ts = input.createdAt.getTime();
  return db.withTransaction(
    Effect.gen(function* () {
      yield* db.unsafe(
        `INSERT INTO references_intro_requests
           (organization_id, id, reference_id, requester_name, requester_email, requester_company_role, context_message, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
        [
          input.organizationId,
          id,
          input.referenceId,
          input.requesterName,
          input.requesterEmail,
          input.requesterCompanyRole,
          input.contextMessage,
          ts,
          ts,
        ],
      );
      yield* db.unsafe(
        `DELETE FROM references_intro_requests
         WHERE organization_id = ?
           AND status != 'pending'
           AND id NOT IN (
             SELECT id FROM references_intro_requests
             WHERE organization_id = ?
             ORDER BY created_at DESC, rowid DESC
             LIMIT ?
           )`,
        [input.organizationId, input.organizationId, maxStoredRequests],
      );
      return {
        id,
        organizationId: input.organizationId,
        referenceId: input.referenceId,
        requesterName: input.requesterName,
        requesterEmail: input.requesterEmail,
        requesterCompanyRole: input.requesterCompanyRole,
        contextMessage: input.contextMessage,
        status: 'pending' as const,
        createdAt: input.createdAt,
        updatedAt: input.createdAt,
      } satisfies IntroRequestRow;
    }),
  );
}

/** Updates the status of an existing introduction request. */
export function updateIntroRequestStatus(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  id: string,
  status: IntroRequestStatus,
  updatedAt: Date,
) {
  return db
    .unsafe<RawIntroRow>(
      `UPDATE references_intro_requests
       SET status = ?, updated_at = ?
       WHERE organization_id = ? AND id = ?
       RETURNING organization_id, id, reference_id, requester_name, requester_email, requester_company_role, context_message, status, created_at, updated_at`,
      [status, updatedAt.getTime(), organizationId, id],
    )
    .pipe(Effect.map((rows) => (rows[0] ? decodeIntroRow(rows[0]) : null)));
}

function clampLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) {
    return defaultLimit;
  }
  return Math.min(maxLimit, Math.max(1, Math.trunc(limit)));
}

/** Lists introduction requests and status counts for one organization. */
export function listIntroRequests(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  options: {
    readonly status?: IntroRequestStatusFilter | undefined;
    readonly limit?: number | undefined;
  } = {},
) {
  return Effect.gen(function* () {
    const summaryRows = yield* db.unsafe<SummaryRow>(
      `SELECT
        count(*) AS total,
        sum(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
        sum(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved,
        sum(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) AS sent,
        sum(CASE WHEN status = 'declined' THEN 1 ELSE 0 END) AS declined
       FROM references_intro_requests
       WHERE organization_id = ?`,
      [organizationId],
    );
    const row = summaryRows[0];
    const summary: IntroRequestSummary = {
      total: SyncDb.asNumber(row?.total),
      pending: SyncDb.asNumber(row?.pending),
      approved: SyncDb.asNumber(row?.approved),
      sent: SyncDb.asNumber(row?.sent),
      declined: SyncDb.asNumber(row?.declined),
    };

    const statusFilter = options.status ?? 'pending';
    const conditions = ['organization_id = ?'];
    const params: (string | number)[] = [organizationId];
    if (statusFilter !== 'all') {
      conditions.push('status = ?');
      params.push(statusFilter);
    }
    const limit = clampLimit(options.limit);
    const rows = yield* db.unsafe<RawIntroRow>(
      `SELECT organization_id, id, reference_id, requester_name, requester_email, requester_company_role, context_message, status, created_at, updated_at
       FROM references_intro_requests
       WHERE ${conditions.join(' AND ')}
       ORDER BY created_at DESC, rowid DESC
       LIMIT ?`,
      [...params, limit],
    );
    return {
      summary,
      rows: rows.map(decodeIntroRow),
    };
  });
}
