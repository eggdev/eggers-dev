import * as linkedin from '@repo/jobs/contract/linkedin';
import * as Rows from '@repo/jobs/repo/rows-fits';
import type { LinkedInRow } from '@repo/jobs/repo/rows-fits';
import * as Sql from '@repo/jobs/repo/sql';
import * as Change from '@repo/sync/contract/change';
import type * as SyncDb from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { Effect } from 'effect';

export function copyToRecord(row: LinkedInRow): linkedin.LinkedIn {
  const { organizationId: _organizationId, updatedAt, ...rest } = row;
  return { ...rest, updatedAt: updatedAt.toISOString() };
}

export const linkedinChange = (row: LinkedInRow) =>
  Change.upsertChange(linkedin.linkedinRecord, copyToRecord(row), {
    organizationId: row.organizationId,
  });

export function findLinkedIn(db: SyncDb.SqlDatabase, organizationId: string) {
  return Sql.rows(
    db,
    Rows.decodeLinkedInRow,
    `SELECT * FROM jobs_linkedin WHERE organization_id = ? AND id = ?`,
    [organizationId, linkedin.linkedinId],
  ).pipe(Effect.map((rows) => rows[0]));
}

export function saveLinkedIn(db: SyncDb.SqlDatabase, row: LinkedInRow) {
  return Sql.upsert(db, 'jobs_linkedin', Rows.decodeLinkedInRow, Rows.encodeLinkedInRow(row)).pipe(
    Effect.flatMap(storedRow('jobs_linkedin')),
  );
}
