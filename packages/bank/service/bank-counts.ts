import * as BankCounts from '@repo/bank/repo/bank-counts';
import type * as SyncDb from '@repo/sync/service/database';

/** Counts of every role, project, fact, technology, school and certification of an organization. */
export function bankCountsOf(db: SyncDb.SqlDatabase, organizationId: string) {
  return BankCounts.countBank(db, organizationId);
}
