import type { Fact, Project, Role } from '@repo/bank/contract/bank';
import { projectChecks, roleChecks } from '@repo/bank/contract/coach';
import type { CoachCheck } from '@repo/bank/contract/coach';
import { readBank } from '@repo/bank/repo/bank';
import { readSuggestions } from '@repo/bank/repo/suggestions';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { Effect } from 'effect';

/**
 * Full owner view of the knowledge bank for server callers outside `@repo/bank`
 * (such as the studio MCP endpoint), including private records, suggestions,
 * and coach warnings computed from the same checks the studio displays.
 */
export function readStudioBank(db: DrizzleDatabase, organizationId: string) {
  return Effect.all({
    bank: readBank(db, organizationId),
    suggestions: readSuggestions(db, organizationId),
  }).pipe(
    Effect.map(({ bank, suggestions }) => {
      const factsByProject = new Map<string, Array<Fact>>();
      for (const fact of bank.facts) {
        const list = factsByProject.get(fact.projectId);
        if (list) {
          list.push(fact);
        } else {
          factsByProject.set(fact.projectId, [fact]);
        }
      }
      const roleWarnings: Record<string, ReadonlyArray<CoachCheck>> = {};
      for (const role of bank.roles) {
        const checks = roleChecks(role, bank.roles);
        if (checks.length > 0) {
          roleWarnings[role.id] = checks;
        }
      }
      const projectWarnings: Record<string, ReadonlyArray<CoachCheck>> = {};
      for (const project of bank.projects) {
        const checks = projectChecks(project, factsByProject.get(project.id) ?? []);
        if (checks.length > 0) {
          projectWarnings[project.id] = checks;
        }
      }
      return {
        ...bank,
        suggestions,
        coachWarnings: { roles: roleWarnings, projects: projectWarnings },
      };
    }),
  );
}

/** Coach warnings for one role against all roles in the bank. */
export function roleCoachWarnings(role: Role, allRoles: ReadonlyArray<Role>) {
  return roleChecks(role, allRoles);
}

/** Coach warnings for one project against its facts. */
export function projectCoachWarnings(project: Project, facts: ReadonlyArray<Fact>) {
  return projectChecks(project, facts);
}
