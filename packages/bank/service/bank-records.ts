import * as BankRepo from '@repo/bank/repo/bank';
import type * as SyncDb from '@repo/sync/service/database';

/**
 * Every role, project and fact of an organization, as records, private ones
 * too. Server code of another package reads the bank here, since the tables
 * stay inside this package. The fit rating reads it; only the owner sees a
 * rating, so private facts may count.
 */
export function bankRecordsOf(db: SyncDb.SqlDatabase, organizationId: string) {
  return BankRepo.readBank(db, organizationId);
}
