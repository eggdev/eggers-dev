import { profileId, profileRecord } from '@repo/profile/contract/profile';
import type { Profile } from '@repo/profile/contract/profile';
import { useRecord } from '@repo/sync/ui/sync-provider';

/**
 * The profile of the organization, from the object pool. It is undefined
 * before the first edit. It loads with the organization group, so a screen
 * needs no gate for it.
 */
export function useProfile(): Profile | undefined {
  return useRecord(profileRecord, profileId);
}
