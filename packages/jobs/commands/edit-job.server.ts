import { isWebAddress } from '@repo/jobs/contract/boards';
import { editJob } from '@repo/jobs/contract/jobs';
import { reconcilePromptAlerts } from '@repo/jobs/contract/prompt-guard';
import { findJob, jobChange, saveJob } from '@repo/jobs/repo/jobs';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

/** Writes the fields of a job that the input names. A link must be a web address, or empty. */
export const editJobServer = serverChange(editJob, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      const current = yield* findJob(db, actor.organizationId, input.id);
      if (!current) {
        return yield* refuse('not-found', 'This job is not in your list.');
      }
      const url = input.url?.trim() ?? current.url;
      if (url !== '' && !isWebAddress(url)) {
        return yield* refuse(
          'invalid-value',
          'The link is not a web address. Paste the whole link, with https://.',
        );
      }
      const now = new Date(yield* Clock.currentTimeMillis);
      const company = input.company ?? current.company;
      const title = input.title ?? current.title;
      const posting = input.posting ?? current.posting;
      const promptAlerts = reconcilePromptAlerts(
        current.promptAlerts,
        { company, title, posting },
        undefined,
        input.posting !== undefined && input.posting !== current.posting,
      );
      const row = yield* saveJob(db, {
        ...current,
        company,
        title,
        place: input.place ?? current.place,
        posting,
        url,
        promptAlerts: [...promptAlerts],
        updatedAt: now,
      });
      return [jobChange(row)];
    }),
});
