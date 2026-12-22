import type * as SyncDb from '@repo/sync/service/database';
import { Effect } from 'effect';

/** Counts every bank table for one organization in a single SQL statement. */
export function countBank(db: SyncDb.SqlDatabase, organizationId: string) {
  return db
    .unsafe<{
      readonly roles: number;
      readonly projects: number;
      readonly facts: number;
      readonly technologies: number;
      readonly education: number;
      readonly certifications: number;
    }>(
      `SELECT
        (SELECT count(*) FROM bank_roles WHERE organization_id = ?) AS roles,
        (SELECT count(*) FROM bank_projects WHERE organization_id = ?) AS projects,
        (SELECT count(*) FROM bank_facts WHERE organization_id = ?) AS facts,
        (SELECT count(*) FROM bank_project_technologies WHERE organization_id = ?) AS technologies,
        (SELECT count(*) FROM bank_education WHERE organization_id = ?) AS education,
        (SELECT count(*) FROM bank_certifications WHERE organization_id = ?) AS certifications`,
      [
        organizationId,
        organizationId,
        organizationId,
        organizationId,
        organizationId,
        organizationId,
      ],
    )
    .pipe(
      Effect.map((rows) => {
        const row = rows[0];
        return {
          roles: Number(row?.roles ?? 0),
          projects: Number(row?.projects ?? 0),
          facts: Number(row?.facts ?? 0),
          technologies: Number(row?.technologies ?? 0),
          education: Number(row?.education ?? 0),
          certifications: Number(row?.certifications ?? 0),
        };
      }),
    );
}
