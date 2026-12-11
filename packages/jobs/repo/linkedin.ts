import * as linkedin from '@repo/jobs/contract/linkedin';
import { jobsLinkedIn } from '@repo/jobs/repo/schema';
import type { LinkedInRow } from '@repo/jobs/repo/schema';
import { upsertChange } from '@repo/sync/contract/change';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { and, eq, getTableName } from 'drizzle-orm';
import { Effect } from 'effect';

export const linkedinChange = ({ organizationId, updatedAt, ...row }: LinkedInRow) =>
  upsertChange(
    linkedin.linkedinRecord,
    { ...row, updatedAt: updatedAt.toISOString() },
    { organizationId },
  );

export function findLinkedIn(db: DrizzleDatabase, organizationId: string) {
  return db
    .select()
    .from(jobsLinkedIn)
    .where(
      and(
        eq(jobsLinkedIn.organizationId, organizationId),
        eq(jobsLinkedIn.id, linkedin.linkedinId),
      ),
    )
    .pipe(Effect.map((rows) => rows[0]));
}

export function saveLinkedIn(db: DrizzleDatabase, row: LinkedInRow) {
  const { id: _id, organizationId: _organizationId, ...fields } = row;
  return db
    .insert(jobsLinkedIn)
    .values(row)
    .onConflictDoUpdate({ target: [jobsLinkedIn.organizationId, jobsLinkedIn.id], set: fields })
    .returning()
    .pipe(Effect.flatMap(storedRow(getTableName(jobsLinkedIn))));
}
