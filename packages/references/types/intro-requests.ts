import type { CannedIntroEmail } from '@repo/references/contract/canned-email';
import type {
  IntroRequestStatus,
  IntroRequestStatusFilter,
} from '@repo/references/contract/public-references';

export type IntroRequestSummary = {
  readonly total: number;
  readonly pending: number;
  readonly approved: number;
  readonly sent: number;
  readonly declined: number;
};

export type IntroRequestItem = {
  readonly id: string;
  readonly status: IntroRequestStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly reference: {
    readonly id: string;
    readonly name: string;
    readonly title: string;
    readonly employer: string;
    readonly email: string;
  } | null;
  readonly requester: {
    readonly name: string;
    readonly email: string;
    readonly companyRole: string;
    readonly contextMessage: string;
    readonly untrustedDataOnly: true;
  };
  readonly cannedEmail: CannedIntroEmail | null;
  readonly cannedEmailProblem?: string | undefined;
};

export type IntroRequestsQuery = {
  readonly status?: IntroRequestStatusFilter | undefined;
  readonly limit?: number | undefined;
};
