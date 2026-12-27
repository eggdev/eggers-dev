import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import * as Coach from '@repo/bank/contract/coach';
import type { CoachCheck } from '@repo/bank/contract/coach';
import * as BankRepo from '@repo/bank/repo/bank';
import * as SuggestionRepo from '@repo/bank/repo/suggestions';
import type * as SyncDb from '@repo/sync/service/database';
import { Effect } from 'effect';

/**
 * Full owner view of the knowledge bank for server callers outside `@repo/bank`
 * (such as the studio MCP endpoint), including private records, suggestions,
 * for the requested organization.
 */
export function readStudioBank(db: SyncDb.SqlDatabase, organizationId: string) {
  return Effect.all({
    bank: BankRepo.readBank(db, organizationId),
    suggestions: SuggestionRepo.readSuggestions(db, organizationId),
  }).pipe(Effect.map(({ bank, suggestions }) => ({ ...bank, suggestions })));
}

/** Coach warnings computed only from the records visible in the response. */
export function coachWarningsOf(
  roles: ReadonlyArray<Role>,
  projects: ReadonlyArray<Project>,
  facts: ReadonlyArray<Fact>,
) {
  const factsByProject = new Map<string, Fact[]>();
  for (const fact of facts) {
    const list = factsByProject.get(fact.projectId);
    if (list) {
      list.push(fact);
    } else {
      factsByProject.set(fact.projectId, [fact]);
    }
  }
  const roleWarnings: globalThis.Record<string, ReadonlyArray<CoachCheck>> = {};
  for (const role of roles) {
    const checks = Coach.roleChecks(role, roles);
    if (checks.length > 0) {
      roleWarnings[role.id] = checks;
    }
  }
  const projectWarnings: globalThis.Record<string, ReadonlyArray<CoachCheck>> = {};
  for (const project of projects) {
    const checks = Coach.projectChecks(project, factsByProject.get(project.id) ?? []);
    if (checks.length > 0) {
      projectWarnings[project.id] = checks;
    }
  }
  return { roles: roleWarnings, projects: projectWarnings };
}
