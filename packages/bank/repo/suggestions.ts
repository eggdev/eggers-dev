import { suggestionRecord } from '@repo/bank/contract/suggestions';
import type { WordingSuggestion } from '@repo/bank/contract/suggestions';
import { bankSuggestions } from '@repo/bank/repo/schema';
import type { SuggestionRow } from '@repo/bank/repo/schema';
import { deleteChange, upsertChange } from '@repo/sync/contract/change';
import { inJson } from '@repo/sync/service/database';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { and, eq, getTableName } from 'drizzle-orm';
import { Effect } from 'effect';

/** The rows of the suggestions of the writing coach, and the records and changes that leave the server. */

const table = bankSuggestions;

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
  upsertChange(suggestionRecord, suggestionToRecord(row), { organizationId: row.organizationId });
export const suggestionRemoval = (row: SuggestionRow) =>
  deleteChange(suggestionRecord, suggestionToRecord(row), { organizationId: row.organizationId });

export function findSuggestion(db: DrizzleDatabase, organizationId: string, id: string) {
  return db
    .select()
    .from(table)
    .where(and(eq(table.organizationId, organizationId), eq(table.id, id)))
    .pipe(Effect.map((rows) => rows[0]));
}

/** Writes one whole suggestion: it inserts the row, or replaces each field. */
export function saveSuggestion(db: DrizzleDatabase, row: SuggestionRow) {
  const { id: _id, organizationId: _organizationId, ...fields } = row;
  return db
    .insert(table)
    .values(row)
    .onConflictDoUpdate({ target: [table.organizationId, table.id], set: fields })
    .returning()
    .pipe(Effect.flatMap(storedRow(getTableName(table))));
}

/** Deletes one suggestion, and returns the row it deleted, if there was one. */
export function deleteSuggestionRow(db: DrizzleDatabase, organizationId: string, id: string) {
  return db
    .delete(table)
    .where(and(eq(table.organizationId, organizationId), eq(table.id, id)))
    .returning();
}

/** Deletes the suggestions of one fact, and returns the rows it deleted. */
export function deleteSuggestionsOfFact(
  db: DrizzleDatabase,
  organizationId: string,
  factId: string,
) {
  return db
    .delete(table)
    .where(
      and(
        eq(table.organizationId, organizationId),
        eq(table.part, 'fact'),
        eq(table.recordId, factId),
      ),
    )
    .returning();
}

/** Every suggestion of an organization, ordered by ID. */
export function readSuggestions(db: DrizzleDatabase, organizationId: string) {
  return db
    .select()
    .from(table)
    .where(eq(table.organizationId, organizationId))
    .orderBy(table.id)
    .pipe(Effect.map((rows) => rows.map(suggestionToRecord)));
}

/** Deletes each suggestion of these projects and their facts, and returns the rows it deleted. */
export function deleteSuggestionsOf(
  db: DrizzleDatabase,
  organizationId: string,
  projectIds: ReadonlyArray<string>,
) {
  if (projectIds.length === 0) {
    return Effect.succeed<Array<SuggestionRow>>([]);
  }
  return db
    .delete(table)
    .where(and(eq(table.organizationId, organizationId), inJson(table.projectId, projectIds)))
    .returning();
}
