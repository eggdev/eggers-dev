import * as StatsContract from '@repo/bank/contract/agent-stats';
import type { AgentStats, AgentStatsDocument } from '@repo/bank/contract/agent-stats';
import * as StatsCheck from '@repo/bank/contract/agent-stats-check';
import * as Change from '@repo/sync/contract/change';
import * as Fields from '@repo/sync/contract/fields';
import * as SyncDb from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { Effect } from 'effect';

export type AgentStatsRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly asOf: string;
  readonly document: AgentStatsDocument;
  readonly written: string[];
  readonly hidden: string[];
  readonly privateKeys: string[];
  readonly projectMade: boolean;
  readonly updatedAt: Date;
};

type SqlAgentStatsRow = {
  readonly id: string;
  readonly organization_id: string;
  readonly as_of: string;
  readonly document: string;
  readonly written: string;
  readonly hidden: string;
  readonly private_keys: string;
  readonly project_made: number;
  readonly updated_at: number;
};

function decodeAgentStats(row: SqlAgentStatsRow): AgentStatsRow {
  // Use the stored date so a valid historical upload never expires on read.
  const checked = StatsCheck.readAgentStats(
    SyncDb.fromJson(row.document, 'object'),
    Date.parse(row.as_of),
  );
  if ('problem' in checked) {
    throw new Error(checked.problem);
  }
  const { document } = checked;
  const written = [...SyncDb.fromJson(row.written, Fields.list('string'))];
  const hidden = [...SyncDb.fromJson(row.hidden, Fields.list('string'))];
  const privateKeys = [...SyncDb.fromJson(row.private_keys, Fields.list('string'))];
  return {
    id: row.id,
    organizationId: row.organization_id,
    asOf: row.as_of,
    document,
    written,
    hidden,
    privateKeys,
    projectMade: SyncDb.fromIntBool(row.project_made),
    updatedAt: SyncDb.fromMs(row.updated_at),
  };
}

/*
 * The one row of the agent stats of an organization, and the record that
 * leaves the server. The keys of the facts it keeps stay on the server.
 */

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
  Change.upsertChange(StatsContract.agentStatsRecord, agentStatsToRecord(row), {
    organizationId: row.organizationId,
  });

export function findAgentStats(db: SyncDb.SqlDatabase, organizationId: string, id: string) {
  return db
    .unsafe<SqlAgentStatsRow>(
      `SELECT * FROM bank_agent_stats
      WHERE organization_id = ? AND id = ? LIMIT 1`,
      [organizationId, id],
    )
    .pipe(Effect.map((rows) => (rows[0] === undefined ? undefined : decodeAgentStats(rows[0]))));
}

export function saveAgentStats(db: SyncDb.SqlDatabase, row: AgentStatsRow) {
  return db
    .unsafe<SqlAgentStatsRow>(
      `INSERT INTO bank_agent_stats (
        id, organization_id, as_of, document, written, hidden, private_keys,
        project_made, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (organization_id, id) DO UPDATE SET
        as_of = excluded.as_of, document = excluded.document,
        written = excluded.written, hidden = excluded.hidden,
        private_keys = excluded.private_keys, project_made = excluded.project_made,
        updated_at = excluded.updated_at
      RETURNING *`,
      [
        row.id,
        row.organizationId,
        row.asOf,
        SyncDb.toJson(row.document),
        SyncDb.toJson(row.written),
        SyncDb.toJson(row.hidden),
        SyncDb.toJson(row.privateKeys),
        SyncDb.toIntBool(row.projectMade),
        SyncDb.toMs(row.updatedAt),
      ],
    )
    .pipe(Effect.flatMap(storedRow('bank_agent_stats')), Effect.map(decodeAgentStats));
}
