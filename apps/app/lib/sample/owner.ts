import type { OwnerProfile } from '@/lib/public-page/public-page-of';
import { owner, profile, roles } from '@/lib/sample/data';

/** The sample owner, as the loader of the public page reads it in a development build. */
export const sampleOwner: OwnerProfile = {
  first: owner.first,
  profile,
  roles,
  questions: [
    `What has ${owner.first} done in payments?`,
    `How did ${owner.first} speed up builds?`,
    `Has ${owner.first} built apps that work offline?`,
    `How can I reach ${owner.first}?`,
  ],
};
