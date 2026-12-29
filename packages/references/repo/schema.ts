import type { IntroRequestStatus } from '@repo/references/contract/public-references';

/** Stored work reference row, including its private server-only email. */
export type ReferenceRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly name: string;
  readonly title: string;
  readonly employer: string;
  readonly email: string;
  readonly sortOrder: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

/** Stored visitor introduction request row. */
export type IntroRequestRow = {
  readonly id: string;
  readonly organizationId: string;
  readonly referenceId: string;
  readonly requesterName: string;
  readonly requesterEmail: string;
  readonly requesterCompanyRole: string;
  readonly contextMessage: string;
  readonly status: IntroRequestStatus;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};
