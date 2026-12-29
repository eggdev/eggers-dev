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
};

type SummaryRow = {
  readonly total: number | null;
  readonly last_7_days: number | null;
  readonly unanswered: number | null;
  readonly fit_checks: number | null;
  readonly unique_visitors: number | null;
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
          (id, organization_id, visitor, asked_at, turn_index, question, answer, known, fit_verdict, latency_ms, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
  };
}

/**
 * Lists recent public chat turns for one organization alongside overall
 * summary counts.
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
        count(*) AS total,
        sum(CASE WHEN asked_at >= ? THEN 1 ELSE 0 END) AS last_7_days,
        sum(CASE WHEN known = 0 AND status = 'answered' THEN 1 ELSE 0 END) AS unanswered,
        sum(CASE WHEN fit_verdict != '' THEN 1 ELSE 0 END) AS fit_checks,
        count(DISTINCT visitor) AS unique_visitors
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
    };

    const conditions = ['organization_id = ?'];
    const params: (string | number)[] = [organizationId];
    if (query.sinceMs !== undefined && Number.isFinite(query.sinceMs)) {
      conditions.push('asked_at >= ?');
      params.push(Math.trunc(query.sinceMs));
    }
    if (query.filter === 'unanswered') {
      conditions.push("known = 0 AND status = 'answered'");
    } else if (query.filter === 'fit-checks') {
      conditions.push("fit_verdict != ''");
    }
    const limit = clampLimit(query.limit);
    const rows = yield* db.unsafe<TurnRow>(
      `SELECT id, visitor, asked_at, turn_index, question, answer, known, fit_verdict, latency_ms, status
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
