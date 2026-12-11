import { bankRecordsOf } from '@repo/bank/service/bank-records';
import { linkedInBankOf, linkedInProfileOf } from '@repo/jobs/contract/linkedin-sources';
import { profileRecordOf } from '@repo/profile/service/profile-records';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { Effect } from 'effect';

export function linkedInRecordsOf(db: DrizzleDatabase, organizationId: string) {
  return Effect.gen(function* () {
    const bank = linkedInBankOf(yield* bankRecordsOf(db, organizationId));
    const profile = linkedInProfileOf(yield* profileRecordOf(db, organizationId));
    return { bank, profile };
  });
}
