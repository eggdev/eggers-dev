import { bankRecordsOf } from '@repo/bank/service/bank-records';
import * as LinkedinSources from '@repo/jobs/contract/linkedin-sources';
import { profileRecordOf } from '@repo/profile/service/profile-records';
import type { SqlDatabase } from '@repo/sync/service/database';
import { Effect } from 'effect';

export function linkedInRecordsOf(db: SqlDatabase, organizationId: string) {
  return Effect.gen(function* () {
    const bank = LinkedinSources.linkedInBankOf(yield* bankRecordsOf(db, organizationId));
    const profile = LinkedinSources.linkedInProfileOf(yield* profileRecordOf(db, organizationId));
    return { bank, profile };
  });
}
