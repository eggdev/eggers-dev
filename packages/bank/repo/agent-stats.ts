import { agentStatsRecord } from '@repo/bank/contract/agent-stats';
import type { AgentStats } from '@repo/bank/contract/agent-stats';
import { bankAgentStats } from '@repo/bank/repo/schema';
import type { AgentStatsRow } from '@repo/bank/repo/schema';
import { upsertChange } from '@repo/sync/contract/change';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { and, eq, getTableName } from 'drizzle-orm';
import { Effect } from 'effect';

/*
 * The one row of the agent stats of an organization, and the record that
 * leaves the server. The keys of the facts it keeps stay on the server.
 */

const table = bankAgentStats;

function agentStatsToRecord(row: AgentStatsRow): AgentStats {
  return {
    id: row.id,
    asOf: row.asOf,
    document: row.document,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** The change that writes the stats to each client of the organization. */
export const agentStatsChange = (row: AgentStatsRow) =>
  upsertChange(agentStatsRecord, agentStatsToRecord(row), { organizationId: row.organizationId });

export function findAgentStats(db: DrizzleDatabase, organizationId: string, id: string) {
  return db
    .select()
    .from(table)
    .where(and(eq(table.organizationId, organizationId), eq(table.id, id)))
    .pipe(Effect.map((rows) => rows[0]));
}

/** Writes the whole row: it inserts it, or replaces each field. */
export function saveAgentStats(db: DrizzleDatabase, row: AgentStatsRow) {
  const { id: _id, organizationId: _organizationId, ...fields } = row;
  return db
    .insert(table)
    .values(row)
    .onConflictDoUpdate({ target: [table.organizationId, table.id], set: fields })
    .returning()
    .pipe(Effect.flatMap(storedRow(getTableName(table))));
}
