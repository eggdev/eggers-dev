import * as PublicChat from '@repo/chat/contract/public-chat';
import type * as VisitorChats from '@repo/chat/types/visitor-chats';
import * as SyncDb from '@repo/sync/service/database';
import { Clock, Effect } from 'effect';
import { SecureRandom } from 'effect/crypto';

/** Keep Durable Object SQLite bounded to the newest 500 turns per organization. */
export const maxStoredTurns = 500;

const defaultLimit = 50;
const maxLimit = 200;
const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

export type NewPublicTurn = {
  readonly id?: string | undefined;
  readonly organizationId: string;
  readonly visitor: string;
  readonly askedAt: number;
  readonly turnIndex: number;
  readonly question: string;
  readonly answer: string;
  readonly known: boolean;
  readonly fitVerdict: PublicChat.FitVerdict;
  readonly latencyMs: number;
  readonly status: PublicChat.VisitorChatStatus;
  readonly isOwner?: boolean | undefined;
  readonly location?: string | undefined;
  readonly org?: string | undefined;
  readonly source?: string | undefined;
};

type SummaryRow = {
  readonly total: number | null;
  readonly last_7_days: number | null;
  readonly unanswered: number | null;
  readonly fit_checks: number | null;
  readonly unique_visitors: number | null;
  readonly owner_tests: number | null;
};

type TurnRow = {
  readonly id: string;
  readonly visitor: string;
  readonly asked_at: number;
  readonly turn_index: number;
  readonly question: string;
  readonly answer: string;
  readonly known: number;
  readonly fit_verdict: string;
  readonly latency_ms: number;
  readonly status: string;
  readonly is_owner: number;
  readonly location: string;
  readonly org: string;
  readonly source: string;
};

/**
 * Inserts one public chat turn and prunes rows beyond the newest 500 for the
 * organization so Durable Object SQLite stays bounded.
 */
export function recordPublicTurn(db: SyncDb.SqlDatabase, turn: NewPublicTurn) {
  const id = turn.id ?? SecureRandom.uuidV4Unsafe();
  return db.withTransaction(
    Effect.gen(function* () {
      yield* db.unsafe(
        `INSERT INTO public_chat_turns
          (id, organization_id, visitor, asked_at, turn_index, question, answer, known, fit_verdict, latency_ms, status, is_owner, location, org, source)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          turn.organizationId,
          turn.visitor,
          Math.trunc(turn.askedAt),
          Math.max(0, Math.trunc(turn.turnIndex)),
          turn.question,
          turn.answer,
          turn.known ? 1 : 0,
          turn.fitVerdict,
          Math.max(0, Math.trunc(turn.latencyMs)),
          turn.status,
          turn.isOwner ? 1 : 0,
          turn.location ?? '',
          turn.org ?? '',
          turn.source ?? '',
        ],
      );
      yield* db.unsafe(
        `DELETE FROM public_chat_turns
         WHERE organization_id = ?
           AND id NOT IN (
             SELECT id FROM public_chat_turns
             WHERE organization_id = ?
             ORDER BY asked_at DESC, rowid DESC
             LIMIT ?
           )`,
        [turn.organizationId, turn.organizationId, maxStoredTurns],
      );
      return id;
    }),
  );
}

function clampLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) {
    return defaultLimit;
  }
  return Math.min(maxLimit, Math.max(1, Math.trunc(limit)));
}

function decodeTurn(row: TurnRow): VisitorChats.VisitorChatTurn {
  const visitor = String(row.visitor);
  return {
    id: String(row.id),
    visitor,
    visitorLabel: visitor.slice(0, 6),
    askedAt: SyncDb.asNumber(row.asked_at),
    turnIndex: SyncDb.asNumber(row.turn_index),
    question: String(row.question),
    answer: String(row.answer),
    known: SyncDb.asNumber(row.known) !== 0,
    fitVerdict: PublicChat.fitVerdicts.find((value) => value === row.fit_verdict) ?? '',
    latencyMs: SyncDb.asNumber(row.latency_ms),
    status: row.status === 'failed' ? 'failed' : 'answered',
    isOwner: SyncDb.asNumber(row.is_owner) !== 0,
    location: SyncDb.asString(row.location),
    org: SyncDb.asString(row.org),
    source: SyncDb.asString(row.source),
  };
}

/**
 * Lists recent public chat turns for one organization alongside overall
 * summary counts. Real-visitor summary counters always count `is_owner = 0`,
 * while `ownerTests` counts `is_owner = 1`.
 */
export function listPublicTurns(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  query: VisitorChats.VisitorChatsQuery = {},
  nowMs?: number,
) {
  return Effect.gen(function* () {
    const now = nowMs ?? (yield* Clock.currentTimeMillis);
    const cutoff = now - sevenDaysMs;
    const summaryRows = yield* db.unsafe<SummaryRow>(
      `SELECT
        sum(CASE WHEN is_owner = 0 THEN 1 ELSE 0 END) AS total,
        sum(CASE WHEN is_owner = 0 AND asked_at >= ? THEN 1 ELSE 0 END) AS last_7_days,
        sum(CASE WHEN is_owner = 0 AND known = 0 AND status = 'answered' THEN 1 ELSE 0 END) AS unanswered,
        sum(CASE WHEN is_owner = 0 AND fit_verdict != '' THEN 1 ELSE 0 END) AS fit_checks,
        count(DISTINCT CASE WHEN is_owner = 0 THEN visitor ELSE NULL END) AS unique_visitors,
        sum(CASE WHEN is_owner = 1 THEN 1 ELSE 0 END) AS owner_tests
      FROM public_chat_turns
      WHERE organization_id = ?`,
      [cutoff, organizationId],
    );
    const summaryRow = summaryRows[0];
    const summary: VisitorChats.VisitorChatSummary = {
      total: SyncDb.asNumber(summaryRow?.total),
      last7Days: SyncDb.asNumber(summaryRow?.last_7_days),
      unanswered: SyncDb.asNumber(summaryRow?.unanswered),
      fitChecks: SyncDb.asNumber(summaryRow?.fit_checks),
      uniqueVisitors: SyncDb.asNumber(summaryRow?.unique_visitors),
      ownerTests: SyncDb.asNumber(summaryRow?.owner_tests),
    };

    const conditions = ['organization_id = ?'];
    const params: (string | number)[] = [organizationId];
    if (query.sinceMs !== undefined && Number.isFinite(query.sinceMs)) {
      conditions.push('asked_at >= ?');
      params.push(Math.trunc(query.sinceMs));
    }
    if (query.filter === 'owner') {
      conditions.push('is_owner = 1');
    } else {
      if (!query.includeOwner) {
        conditions.push('is_owner = 0');
      }
      if (query.filter === 'unanswered') {
        conditions.push("known = 0 AND status = 'answered'");
      } else if (query.filter === 'fit-checks') {
        conditions.push("fit_verdict != ''");
      }
    }
    const limit = clampLimit(query.limit);
    const rows = yield* db.unsafe<TurnRow>(
      `SELECT id, visitor, asked_at, turn_index, question, answer, known, fit_verdict, latency_ms, status, is_owner, location, org, source
       FROM public_chat_turns
       WHERE ${conditions.join(' AND ')}
       ORDER BY asked_at DESC, rowid DESC
       LIMIT ?`,
      [...params, limit],
    );

    return {
      summary,
      turns: rows.map(decodeTurn),
    };
  });
}

/**
 * Updates `is_owner` on all turns matching `visitor` (exact hash or 6+ char
 * hex prefix) or on a single turn matching `turnId`, returning updated count.
 */
export function setVisitorOwner(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  input: VisitorChats.MarkVisitorOwnerInput,
) {
  const flag = input.isOwner ? 1 : 0;
  const visitor = input.visitor?.trim() ?? '';
  if (visitor) {
    if (/^[0-9a-f]{6,63}$/iu.test(visitor)) {
      return db
        .unsafe<{ readonly id: string }>(
          `UPDATE public_chat_turns
           SET is_owner = ?
           WHERE organization_id = ? AND (visitor = ? OR visitor LIKE ?)
           RETURNING id`,
          [flag, organizationId, visitor, `${visitor.toLowerCase()}%`],
        )
        .pipe(Effect.map((rows) => rows.length));
    }
    return db
      .unsafe<{ readonly id: string }>(
        `UPDATE public_chat_turns
         SET is_owner = ?
         WHERE organization_id = ? AND visitor = ?
         RETURNING id`,
        [flag, organizationId, visitor],
      )
      .pipe(Effect.map((rows) => rows.length));
  }
  const turnId = input.turnId?.trim() ?? '';
  if (turnId) {
    return db
      .unsafe<{ readonly id: string }>(
        `UPDATE public_chat_turns
         SET is_owner = ?
         WHERE organization_id = ? AND id = ?
         RETURNING id`,
        [flag, organizationId, turnId],
      )
      .pipe(Effect.map((rows) => rows.length));
  }
  return Effect.succeed(0);
}
