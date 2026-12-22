import * as Suggestions from '@repo/bank/contract/suggestions';
import type { WordingSuggestion } from '@repo/bank/contract/suggestions';
import * as Change from '@repo/sync/contract/change';
import * as SyncDb from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { Effect } from 'effect';

export type SuggestionRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly projectId: string;
  readonly recordId: string;
  readonly part: WordingSuggestion['part'];
  readonly state: WordingSuggestion['state'];
  readonly problem: WordingSuggestion['problem'];
  readonly original: string;
  readonly text: string;
  readonly updatedAt: Date;
};

type SqlSuggestionRow = {
  readonly id: string;
  readonly organization_id: string;
  readonly project_id: string;
  readonly record_id: string;
  readonly part: WordingSuggestion['part'];
  readonly state: WordingSuggestion['state'];
  readonly problem: WordingSuggestion['problem'];
  readonly original: string;
  readonly text: string;
  readonly updated_at: number;
};

function decodeSuggestion(row: SqlSuggestionRow): SuggestionRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    projectId: row.project_id,
    recordId: row.record_id,
    part: row.part,
    state: row.state,
    problem: row.problem,
    original: row.original,
    text: row.text,
    updatedAt: SyncDb.fromMs(row.updated_at),
  };
}

/** The rows of the suggestions of the writing coach, and the records and changes that leave the server. */

function suggestionToRecord(row: SuggestionRow): WordingSuggestion {
  return {
    id: row.id,
    projectId: row.projectId,
    recordId: row.recordId,
    part: row.part,
    state: row.state,
    problem: row.problem,
    original: row.original,
    text: row.text,
    updatedAt: row.updatedAt.toISOString(),
  };
}

export const suggestionChange = (row: SuggestionRow) =>
  Change.upsertChange(Suggestions.suggestionRecord, suggestionToRecord(row), {
    organizationId: row.organizationId,
  });
export const suggestionRemoval = (row: SuggestionRow) =>
  Change.deleteChange(Suggestions.suggestionRecord, suggestionToRecord(row), {
    organizationId: row.organizationId,
  });

export function findSuggestion(db: SyncDb.SqlDatabase, organizationId: string, id: string) {
  return db
    .unsafe<SqlSuggestionRow>(
      `SELECT * FROM bank_suggestions
      WHERE organization_id = ? AND id = ? LIMIT 1`,
      [organizationId, id],
    )
    .pipe(Effect.map((rows) => (rows[0] === undefined ? undefined : decodeSuggestion(rows[0]))));
}

export function saveSuggestion(db: SyncDb.SqlDatabase, row: SuggestionRow) {
  return db
    .unsafe<SqlSuggestionRow>(
      `INSERT INTO bank_suggestions (
        id, organization_id, project_id, record_id, part, state, problem,
        original, text, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (organization_id, id) DO UPDATE SET
        project_id = excluded.project_id, record_id = excluded.record_id,
        part = excluded.part, state = excluded.state,
        problem = excluded.problem, original = excluded.original,
        text = excluded.text, updated_at = excluded.updated_at
      RETURNING *`,
      [
        row.id,
        row.organizationId,
        row.projectId,
        row.recordId,
        row.part,
        row.state,
        row.problem,
        row.original,
        row.text,
        SyncDb.toMs(row.updatedAt),
      ],
    )
    .pipe(Effect.flatMap(storedRow('bank_suggestions')), Effect.map(decodeSuggestion));
}

export function deleteSuggestionRow(db: SyncDb.SqlDatabase, organizationId: string, id: string) {
  return db
    .unsafe<SqlSuggestionRow>(
      `DELETE FROM bank_suggestions
      WHERE organization_id = ? AND id = ? RETURNING *`,
      [organizationId, id],
    )
    .pipe(Effect.map((rows) => rows.map(decodeSuggestion)));
}

export function deleteSuggestionsOfFact(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  factId: string,
) {
  return db
    .unsafe<SqlSuggestionRow>(
      `DELETE FROM bank_suggestions
      WHERE organization_id = ? AND part = 'fact' AND record_id = ? RETURNING *`,
      [organizationId, factId],
    )
    .pipe(Effect.map((rows) => rows.map(decodeSuggestion)));
}

export function readSuggestions(db: SyncDb.SqlDatabase, organizationId: string) {
  return db
    .unsafe<SqlSuggestionRow>(
      `SELECT * FROM bank_suggestions
      WHERE organization_id = ? ORDER BY id`,
      [organizationId],
    )
    .pipe(Effect.map((rows) => rows.map((row) => suggestionToRecord(decodeSuggestion(row)))));
}

export function deleteSuggestionsOf(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  projectIds: ReadonlyArray<string>,
) {
  return db
    .unsafe<SqlSuggestionRow>(
      `DELETE FROM bank_suggestions
      WHERE organization_id = ? AND project_id IN (SELECT value FROM json_each(?)) RETURNING *`,
      [organizationId, SyncDb.jsonListParam(projectIds)],
    )
    .pipe(Effect.map((rows) => rows.map(decodeSuggestion)));
}
