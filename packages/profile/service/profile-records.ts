import * as ProfileRepo from '@repo/profile/repo/profile';
import type { SqlDatabase } from '@repo/sync/service/database';
import { Effect } from 'effect';

/**
 * The owner's profile as a record, or null before the first edit. Server code
 * of another package reads the profile here, since the table stays inside
 * this package. It holds the private fields too, such as the voice: the
 * caller picks what it may pass on.
 */
export function profileRecordOf(db: SqlDatabase, organizationId: string) {
  return ProfileRepo.findProfile(db, organizationId).pipe(
    Effect.map((row) => (row ? ProfileRepo.toRecord(row) : null)),
  );
}
