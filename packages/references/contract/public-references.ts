import * as Sanitize from '@repo/references/contract/sanitize';
import * as Fields from '@repo/sync/contract/fields';
import type { TypeOf } from '@repo/sync/contract/fields';

/**
 * The public projection of a work reference: ONLY id, name, title, employer.
 * Emails, phones, LinkedIn URLs, and private notes are never part of the
 * public payload.
 */
export const publicReferenceFields = {
  id: 'string',
  name: 'string',
  title: 'string',
  employer: 'string',
} as const;
export type PublicReference = TypeOf<typeof publicReferenceFields>;

/**
 * Explicitly selects only the public fields of a reference so private fields
 * such as `email` can never leak into a public payload.
 */
export function publicReferenceOf(reference: {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly employer: string;
}): PublicReference {
  return {
    id: reference.id,
    name: Sanitize.stripHtmlAndControls(reference.name),
    title: Sanitize.stripHtmlAndControls(reference.title),
    employer: Sanitize.stripHtmlAndControls(reference.employer),
  };
}

/** The JSON body accepted by `POST /public/references/request`. */
export const publicIntroRequestFields = {
  referenceId: Fields.text({ min: 1, max: 120 }),
  requesterName: Fields.text({ min: 1, max: Sanitize.referencesLimits.requesterName }),
  requesterEmail: Fields.text({ min: 3, max: Sanitize.referencesLimits.email }),
  requesterCompanyRole: Fields.optional(
    Fields.text({ max: Sanitize.referencesLimits.companyRole }),
  ),
  contextMessage: Fields.optional(Fields.text({ max: Sanitize.referencesLimits.contextMessage })),
} as const;
export type PublicIntroRequestBody = TypeOf<typeof publicIntroRequestFields>;

export const introRequestStatuses = ['pending', 'approved', 'sent', 'declined'] as const;
export type IntroRequestStatus = (typeof introRequestStatuses)[number];

export const introRequestStatusFilters = [
  'pending',
  'approved',
  'sent',
  'declined',
  'all',
] as const;
export type IntroRequestStatusFilter = (typeof introRequestStatusFilters)[number];
