import { editRole } from '@repo/bank/contract/bank';
import type { Role } from '@repo/bank/contract/bank';
import {
  datesProblem,
  notAWebsiteFor,
  roleWebsiteOf,
  roleWebsiteProblem,
} from '@repo/bank/contract/checks';
import { roleKindOf } from '@repo/bank/contract/role-kind';
import { findRole, roleChange, roleToRecord, roleToRow, saveRole } from '@repo/bank/repo/bank';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/** The parser fields and the resume mark of a role after an edit: each one the input names, else the stored one. */
const parserFieldsOf = (
  current: Role,
  input: Pick<Role, 'standardTitle' | 'location' | 'legalName' | 'resumeRole'>,
) => ({
  standardTitle: input.standardTitle ?? current.standardTitle ?? '',
  location: input.location ?? current.location ?? '',
  legalName: input.legalName ?? current.legalName ?? '',
  resumeRole: input.resumeRole ?? current.resumeRole ?? '',
});

/**
 * Writes the fields of a role that the input names. The server checks the
 * dates that result, so an end can never come before the start, even when
 * two edits change them one at a time. The website of a job saves as its
 * origin, and of a side project as its whole link, under the kind that
 * results: a side project turned into a job keeps only the origin. One that
 * is not a website is refused.
 */
export const editRoleServer = serverChange(editRole, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const stored = yield* findRole(db, actor.organizationId, input.id);
      if (!stored) {
        return yield* refuse('not-found', 'This role is not in your bank.');
      }
      const current = roleToRecord(stored);
      const kind = input.kind ?? roleKindOf(current);
      const typedWebsite = input.website ?? current.website ?? '';
      const websiteProblem = roleWebsiteProblem(typedWebsite, kind);
      const website = roleWebsiteOf(typedWebsite, kind);
      if (websiteProblem || website === undefined) {
        return yield* refuse('invalid-value', websiteProblem ?? notAWebsiteFor(kind));
      }
      const next = {
        ...current,
        kind,
        employer: input.employer ?? current.employer,
        website,
        title: input.title ?? current.title,
        ...parserFieldsOf(current, input),
        start: input.start ?? current.start,
        end: input.end ?? current.end,
      };
      const problem = datesProblem(next);
      if (problem) {
        return yield* refuse('invalid-value', problem);
      }
      const now = new Date(yield* Clock.currentTimeMillis).toISOString();
      const row = roleToRow({ ...next, updatedAt: now }, actor.organizationId);
      return [roleChange(yield* saveRole(db, row))];
    }),
});
