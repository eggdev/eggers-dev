import { findProfile, toRecord } from '@repo/profile/repo/profile';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { Effect } from 'effect';

/**
 * The owner's profile as a record, or null before the first edit. Server code
 * of another package reads the profile here, since the table stays inside
 * this package. It holds the private fields too, such as the voice: the
 * caller picks what it may pass on.
 */
export function profileRecordOf(db: DrizzleDatabase, organizationId: string) {
  return findProfile(db, organizationId).pipe(Effect.map((row) => (row ? toRecord(row) : null)));
}
