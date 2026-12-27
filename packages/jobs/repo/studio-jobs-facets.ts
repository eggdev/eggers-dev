import type * as SyncDb from '@repo/sync/service/database';
import { Effect } from 'effect';

type JobFacets = {
  readonly places: ReadonlyArray<string>;
  readonly roles: ReadonlyArray<string>;
  readonly skills: ReadonlyArray<string>;
};

/** Distinct places, departments, and fit skill/technology names for the jobs filter pickers. */
export function queryJobFacets(db: SyncDb.SqlDatabase, organizationId: string) {
  return Effect.gen(function* () {
    const placeRows = yield* db.unsafe<{ place: string }>(
      `SELECT place FROM jobs_jobs WHERE organization_id = ? AND place != '' GROUP BY place ORDER BY count(*) DESC LIMIT 30`,
      [organizationId],
    );
    const roleRows = yield* db.unsafe<{ department: string }>(
      `SELECT department FROM jobs_jobs WHERE organization_id = ? AND department != '' GROUP BY department ORDER BY count(*) DESC LIMIT 20`,
      [organizationId],
    );
    const skillRows = yield* db.unsafe<{ name: string; total: number }>(
      `SELECT json_extract(item.value, '$.name') AS name, count(*) AS total
       FROM jobs_fits f, json_each(coalesce(f.skills, '[]')) AS item
       WHERE f.organization_id = ? AND json_extract(item.value, '$.name') != ''
       GROUP BY name
       UNION ALL
       SELECT json_extract(item.value, '$.name') AS name, count(*) AS total
       FROM jobs_fits f, json_each(coalesce(f.technologies, '[]')) AS item
       WHERE f.organization_id = ? AND json_extract(item.value, '$.name') != ''
       GROUP BY name`,
      [organizationId, organizationId],
    );
    const byLower = new Map<string, { name: string; total: number }>();
    for (const row of skillRows) {
      if (!row.name) {
        continue;
      }
      const key = row.name.toLowerCase();
      const existing = byLower.get(key);
      byLower.set(key, {
        name: existing?.name ?? row.name,
        total: (existing?.total ?? 0) + row.total,
      });
    }
    return {
      places: placeRows.map((row) => row.place),
      roles: roleRows.map((row) => row.department),
      skills: [...byLower.values()]
        .toSorted((a, b) => b.total - a.total || a.name.localeCompare(b.name))
        .slice(0, 40)
        .map((skill) => skill.name),
    } satisfies JobFacets;
  });
}
