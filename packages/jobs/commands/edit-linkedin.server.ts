import { editLinkedIn } from '@repo/jobs/contract/linkedin';
import {
  linkedInEditSources,
  linkedInEditedVersion,
  linkedInSourcesRemoved,
  linkedInTextProblem,
} from '@repo/jobs/contract/linkedin-sources';
import { findLinkedIn, linkedinChange, saveLinkedIn } from '@repo/jobs/repo/linkedin';
import { linkedInRecordsOf } from '@repo/jobs/service/linkedin-records';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

export const editLinkedInServer = serverChange(editLinkedIn, {
  run: ({ section, roleId, text: value }, { db, actor: { organizationId }, refuse }) =>
    Effect.gen(function* () {
      const current = yield* findLinkedIn(db, organizationId);
      if (!current?.bankVersion || current.state === 'writing') {
        return yield* refuse('invalid-value', 'Wait for LinkedIn copy before editing it.');
      }
      const targetRole = roleId ?? undefined;
      if (
        section === 'entry'
          ? !current.entries.some((entry) => entry.roleId === targetRole)
          : targetRole !== undefined
      ) {
        return yield* refuse('invalid-value', 'Choose a section of your LinkedIn copy.');
      }

      const { bank, profile } = yield* linkedInRecordsOf(db, organizationId);
      if (linkedInSourcesRemoved(bank, current.bankVersion)) {
        return yield* refuse(
          'invalid-value',
          'Rewrite your LinkedIn copy after removing a source.',
        );
      }
      const { sources, factIds, found } = linkedInEditSources(bank, profile, targetRole);
      if (!found) {
        return yield* refuse('invalid-value', 'This role is no longer in your public copy.');
      }
      const text = value.trim();
      const problem = linkedInTextProblem(section, text, sources);
      if (problem) {
        return yield* refuse('invalid-value', problem);
      }

      return [
        linkedinChange(
          yield* saveLinkedIn(db, {
            ...current,
            ...(section === 'entry'
              ? {
                  entries: current.entries.map((entry) =>
                    entry.roleId === targetRole ? { roleId: entry.roleId, text, factIds } : entry,
                  ),
                }
              : { [section]: text }),
            bankVersion: linkedInEditedVersion(bank, current.bankVersion),
            updatedAt: new Date(
              Math.max(yield* Clock.currentTimeMillis, current.updatedAt.getTime() + 1),
            ),
          }),
        ),
      ];
    }),
});
