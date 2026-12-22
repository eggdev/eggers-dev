import * as AgentStats from '@repo/bank/contract/agent-stats';
import type { AgentKey, AgentStatsDocument } from '@repo/bank/contract/agent-stats';
import * as AgentStatsFacts from '@repo/bank/contract/agent-stats-facts';
import * as Bank from '@repo/bank/contract/bank';
import * as Catalog from '@repo/bank/contract/catalog';
import * as AgentStatsRepo from '@repo/bank/repo/agent-stats';
import type { AgentStatsRow } from '@repo/bank/repo/agent-stats';
import * as BankRepo from '@repo/bank/repo/bank';
import type { FactRow } from '@repo/bank/repo/bank';
import * as TechnologyRepo from '@repo/bank/repo/technologies';
import type * as SyncDb from '@repo/sync/service/database';
import type { Change } from '@repo/sync/types/protocol';
import { Effect } from 'effect';

/**
 * Keeps the bank in step with an upload of the agent stats, in one
 * transaction. The owner stays in charge of every record it touches:
 *
 * - The project is made once, with `agentStatsProjectId`. The owner may edit
 *   it, move it or delete it; a deleted project stays gone, and its facts with it.
 * - Each fact of `statsFactsOf` has the ID `agent-stats-<key>` and the source
 *   `agent-stats`. A refresh changes only its text, so a fact the owner marked
 *   "Private" stays private. A fact whose measure is gone is removed, and its
 *   "Private" mark is kept in `privateKeys`, so it comes back private. A fact
 *   the owner deleted is remembered in `hidden` and never added back.
 * - A fact the owner wrote, in this project or any other, is never touched,
 *   even one with a stats ID: its key is hidden from then on.
 * - Each technology is confirmed once; one the owner removed stays dismissed.
 */

/** The ID of the fact of one key. */
export const statsFactIdOf = (key: string) => `${AgentStats.agentStatsProjectId}-${key}`;

/** The project as the server makes it, once. */
const statsProjectWords = {
  name: 'Agent-driven development',
  context:
    "Building software by directing AI coding agents. The facts below are measured from the owner's own tools and refresh each day: commits and pull requests on GitHub that carry an agent's attribution, the runs of T3 Code, and the tokens of T3 Code's Usage tab.",
} as const;

/** The agents that the document measures in any source. */
function measuredAgents(document: AgentStatsDocument): ReadonlySet<AgentKey> {
  return new Set(
    [
      ...(document.github?.agents ?? []).filter((item) => item.commits + item.pullRequests > 0),
      ...(document.t3?.agents ?? []).filter((item) => item.runs > 0),
      ...(document.usage?.agents ?? []).filter((item) => item.allTime.total > 0),
    ].map((item) => item.agent),
  );
}

function syncProject(db: SyncDb.SqlDatabase, organizationId: string, made: boolean, at: Date) {
  return Effect.gen(function* () {
    const found = yield* BankRepo.findProject(db, organizationId, AgentStats.agentStatsProjectId);
    const none: Change[] = [];
    if (found || made) {
      return { project: found, changes: none };
    }
    const saved = yield* BankRepo.saveProject(db, {
      id: AgentStats.agentStatsProjectId,
      organizationId,
      roleId: '',
      ...statsProjectWords,
      action: '',
      result: '',
      learning: '',
      teamSize: '',
      partners: '',
      reach: '',
      active: true,
      private: false,
      createdAt: at,
      updatedAt: at,
    });
    return { project: saved, changes: [BankRepo.projectChange(saved)] };
  });
}

function syncFacts(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  document: AgentStatsDocument,
  kept: AgentStatsRow | undefined,
  at: Date,
) {
  return Effect.gen(function* () {
    const facts = AgentStatsFacts.statsFactsOf(document);
    const hidden = new Set<string>(kept?.hidden);
    const privateKeys = new Set<string>(kept?.privateKeys);
    // Each row by its ID, in any project and of any source: a row with a
    // stats ID that is not a stats fact of the project is the owner's, so
    // the key is off-limits from now on.
    const rows = new Map<string, FactRow>();
    for (const key of new Set([...facts.map((fact) => fact.key), ...(kept?.written ?? [])])) {
      const row = yield* BankRepo.findFact(db, organizationId, statsFactIdOf(key));
      if (!row) {
        if (kept?.written.includes(key)) {
          hidden.add(key);
        }
      } else if (AgentStats.isStatsFact(row) && row.projectId === AgentStats.agentStatsProjectId) {
        rows.set(key, row);
        if (row.private) {
          privateKeys.add(key);
        } else {
          privateKeys.delete(key);
        }
      } else {
        hidden.add(key);
      }
    }
    const wanted = facts.filter((fact) => !hidden.has(fact.key));
    const changes: Change[] = [];
    for (const { key, text } of wanted) {
      const current = rows.get(key);
      if (current?.text === text) {
        continue;
      }
      const row: FactRow = current
        ? { ...current, text, updatedAt: at }
        : {
            id: statsFactIdOf(key),
            organizationId,
            projectId: AgentStats.agentStatsProjectId,
            text,
            source: 'agent-stats',
            tier: '',
            private: privateKeys.has(key),
            createdAt: at,
            updatedAt: at,
          };
      changes.push(BankRepo.factChange(yield* BankRepo.saveFact(db, row)));
    }
    const keys = new Set(wanted.map((fact) => fact.key));
    for (const [key, row] of rows) {
      if (!keys.has(key)) {
        const removed = yield* BankRepo.deleteFactRow(db, organizationId, row.id);
        changes.push(...removed.map(BankRepo.factRemoval));
      }
    }
    return {
      changes,
      written: [...keys],
      hidden: [...hidden].toSorted(),
      privateKeys: [...privateKeys].toSorted(),
    };
  });
}

function syncTechnologies(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  document: AgentStatsDocument,
  at: Date,
) {
  return Effect.gen(function* () {
    const present = new Set(
      (yield* TechnologyRepo.technologiesOfProject(
        db,
        organizationId,
        AgentStats.agentStatsProjectId,
      )).map((row) => row.key),
    );
    const keys = [
      ...AgentStats.agentStatsTechnologies,
      ...[...measuredAgents(document)].map((agent) => AgentStats.agentTechnologies[agent]),
    ];
    const changes: Change[] = [];
    for (const key of keys.filter((each) => !present.has(each))) {
      const entry = Catalog.catalog.find((each) => each.key === key);
      if (entry) {
        const saved = yield* TechnologyRepo.saveTechnology(db, {
          id: Bank.technologyIdOf(AgentStats.agentStatsProjectId, key),
          organizationId,
          projectId: AgentStats.agentStatsProjectId,
          key,
          name: entry.name,
          status: 'confirmed',
          source: 'found',
          evidence: '',
          createdAt: at,
          updatedAt: at,
        });
        changes.push(TechnologyRepo.technologyChange(saved));
      }
    }
    return changes;
  });
}

/**
 * Writes an upload: the merged document, and the project, its facts and its
 * technologies. A document that changes nothing of the kept one writes
 * nothing, so a repeat of an upload is a no-op.
 */
export function syncAgentStats(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  document: AgentStatsDocument,
  at: Date,
) {
  return Effect.gen(function* () {
    const kept = yield* AgentStatsRepo.findAgentStats(db, organizationId, AgentStats.agentStatsId);
    const merged = AgentStats.mergedAgentStats(kept?.document ?? null, document);
    if (kept && JSON.stringify(kept.document) === JSON.stringify(merged)) {
      return [];
    }
    const { project, changes } = yield* syncProject(
      db,
      organizationId,
      kept?.projectMade ?? false,
      at,
    );
    const facts = project
      ? yield* syncFacts(db, organizationId, merged, kept, at)
      : {
          changes: [],
          written: [],
          hidden: kept?.hidden ?? [],
          privateKeys: kept?.privateKeys ?? [],
        };
    if (project) {
      changes.push(...facts.changes, ...(yield* syncTechnologies(db, organizationId, merged, at)));
    }
    const { written, hidden, privateKeys } = facts;
    const saved = yield* AgentStatsRepo.saveAgentStats(db, {
      id: AgentStats.agentStatsId,
      organizationId,
      asOf: merged.asOf,
      document: merged,
      written,
      hidden,
      privateKeys,
      projectMade: true,
      updatedAt: at,
    });
    return [...changes, AgentStatsRepo.agentStatsChange(saved)];
  });
}
