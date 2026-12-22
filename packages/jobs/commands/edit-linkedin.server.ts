import * as Linkedin from '@repo/jobs/contract/linkedin';
import * as LinkedinSources from '@repo/jobs/contract/linkedin-sources';
import * as LinkedinModule from '@repo/jobs/repo/linkedin';
import { linkedInRecordsOf } from '@repo/jobs/service/linkedin-records';
import * as Publication from '@repo/jobs/service/publication.server';
import { Clock, Effect } from 'effect';

export const editLinkedInServer = Publication.serverChange(Linkedin.editLinkedIn, {
  run: ({ section, roleId, text: value }, { db, actor: { organizationId }, refuse }) =>
    Effect.gen(function* () {
      const current = yield* LinkedinModule.findLinkedIn(db, organizationId);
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
      if (LinkedinSources.linkedInSourcesRemoved(bank, current.bankVersion)) {
        return yield* refuse(
          'invalid-value',
          'Rewrite your LinkedIn copy after removing a source.',
        );
      }
      const { sources, factIds, found } = LinkedinSources.linkedInEditSources(
        bank,
        profile,
        targetRole,
      );
      if (!found) {
        return yield* refuse('invalid-value', 'This role is no longer in your public copy.');
      }
      const text = value.trim();
      const problem = LinkedinSources.linkedInTextProblem(section, text, sources);
      if (problem) {
        return yield* refuse('invalid-value', problem);
      }

      return [
        LinkedinModule.linkedinChange(
          yield* LinkedinModule.saveLinkedIn(db, {
            ...current,
            ...(section === 'entry'
              ? {
                  entries: current.entries.map((entry) =>
                    entry.roleId === targetRole ? { roleId: entry.roleId, text, factIds } : entry,
                  ),
                }
              : { [section]: text }),
            bankVersion: LinkedinSources.linkedInEditedVersion(bank, current.bankVersion),
            updatedAt: new Date(
              Math.max(yield* Clock.currentTimeMillis, current.updatedAt.getTime() + 1),
            ),
          }),
        ),
      ];
    }),
});
