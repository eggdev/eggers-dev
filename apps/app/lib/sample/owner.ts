import type { OwnerInformation } from '@/lib/public-page/public-page-of';
import { roles } from '@/lib/sample/data';

/**
 * The sample bank of a development build, beside the real profile on the
 * public page, and the questions that the page suggests about it. The
 * questions use the first name of the real profile.
 */
export const sampleBank: Omit<OwnerInformation, 'profile'> = {
  roles,
  questions: (first) => [
    `What has ${first} done in payments?`,
    `How did ${first} speed up builds?`,
    `Has ${first} built apps that work offline?`,
    `How can I reach ${first}?`,
  ],
};
