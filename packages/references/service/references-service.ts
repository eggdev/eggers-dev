import { profileRecordOf } from '@repo/profile/service/profile-records';
import * as CannedEmail from '@repo/references/contract/canned-email';
import * as ReferencesRepo from '@repo/references/repo/references';
import * as RequestsRepo from '@repo/references/repo/requests';
import type * as IntroTypes from '@repo/references/types/intro-requests';
import type { SqlDatabase } from '@repo/sync/service/database';
import { Effect } from 'effect';

function ownerFirstNameOf(profileName: string | undefined): string {
  const first = (profileName ?? '').trim().split(/\s+/u)[0] ?? '';
  return first || 'Brendan';
}

/** Owner read of all references, including private emails. */
export function listOwnerReferences(db: SqlDatabase, organizationId: string) {
  return ReferencesRepo.listReferences(db, organizationId).pipe(
    Effect.map((rows) => rows.map(ReferencesRepo.toRecord)),
  );
}

/**
 * Owner read of introduction requests with reference details and the fixed
 * canned introduction email rendered from validated slots (no LLM involved).
 */
export function listIntroductionRequests(
  db: SqlDatabase,
  organizationId: string,
  query: IntroTypes.IntroRequestsQuery = {},
) {
  return Effect.gen(function* () {
    const [result, references, profile] = yield* Effect.all([
      RequestsRepo.listIntroRequests(db, organizationId, query),
      ReferencesRepo.listReferences(db, organizationId),
      profileRecordOf(db, organizationId),
    ]);
    const refById = new Map(references.map((ref) => [ref.id, ref]));
    const ownerFirstName = ownerFirstNameOf(profile?.name);

    const requests: ReadonlyArray<IntroTypes.IntroRequestItem> = result.rows.map((row) => {
      const ref = refById.get(row.referenceId) ?? null;
      const draft = ref
        ? CannedEmail.renderCannedIntroEmail({
            ownerFirstName,
            referenceName: ref.name,
            referenceEmail: ref.email,
            requesterName: row.requesterName,
            requesterEmail: row.requesterEmail,
            requesterCompanyRole: row.requesterCompanyRole,
            contextMessage: row.contextMessage,
          })
        : ({
            ok: false,
            problem: 'Referenced person is no longer in the references list.',
          } as const);

      return {
        id: row.id,
        status: row.status,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        reference: ref
          ? {
              id: ref.id,
              name: ref.name,
              title: ref.title,
              employer: ref.employer,
              email: ref.email,
            }
          : null,
        requester: {
          name: row.requesterName,
          email: row.requesterEmail,
          companyRole: row.requesterCompanyRole,
          contextMessage: row.contextMessage,
          untrustedDataOnly: true,
        },
        cannedEmail: draft.ok ? draft.email : null,
        ...(draft.ok ? {} : { cannedEmailProblem: draft.problem }),
      };
    });

    return {
      summary: result.summary,
      requests,
    };
  });
}
