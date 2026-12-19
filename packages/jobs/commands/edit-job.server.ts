import { isWebAddress } from '@repo/jobs/contract/boards';
import { editJob, jobsLimits } from '@repo/jobs/contract/jobs';
import { mergePromptAlerts, reconcilePromptAlerts } from '@repo/jobs/contract/prompt-guard';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import { findJob, jobChange, saveJob } from '@repo/jobs/repo/jobs';
import { extractPastedHtml } from '@repo/jobs/service/html-stealth';
import { serverChange } from '@repo/sync/commands/server-change.server';
import { Clock, Effect } from 'effect';

function cleanedEdit(
  input: {
    readonly company?: string | null;
    readonly title?: string | null;
    readonly place?: string | null;
    readonly posting?: string | null;
  },
  current: {
    readonly company: string;
    readonly title: string;
    readonly place: string;
    readonly posting: string;
    readonly promptAlerts?: ReadonlyArray<PromptAlert> | null;
  },
) {
  const parsedCompany =
    typeof input.company === 'string' ? extractPastedHtml(input.company, jobsLimits.company) : null;
  const parsedTitle =
    typeof input.title === 'string' ? extractPastedHtml(input.title, jobsLimits.title) : null;
  const parsedPlace =
    typeof input.place === 'string' ? extractPastedHtml(input.place, jobsLimits.place) : null;
  const parsedPosting =
    typeof input.posting === 'string' ? extractPastedHtml(input.posting, jobsLimits.posting) : null;
  const company = parsedCompany ? parsedCompany.text.replaceAll('\n', ' ').trim() : current.company;
  const title = parsedTitle ? parsedTitle.text.replaceAll('\n', ' ').trim() : current.title;
  const place = parsedPlace ? parsedPlace.text.replaceAll('\n', ' ').trim() : current.place;
  const posting = parsedPosting ? parsedPosting.text : current.posting;
  const stealthAlerts = mergePromptAlerts(
    parsedCompany?.alerts,
    parsedTitle?.alerts,
    parsedPlace?.alerts,
    parsedPosting?.alerts,
  );
  const postingChanged = parsedPosting !== null && input.posting !== current.posting;
  const priorStealth = (current.promptAlerts ?? []).filter(
    (alert) => alert.kind === 'hidden-html' || alert.kind === 'hidden-unicode',
  );
  let incomingStealth: ReadonlyArray<PromptAlert> | undefined;
  if (postingChanged || parsedPosting?.hadHtml) {
    incomingStealth = stealthAlerts;
  } else if (stealthAlerts.length > 0) {
    incomingStealth = mergePromptAlerts(priorStealth, stealthAlerts);
  }
  return {
    company,
    title,
    place,
    posting,
    postingChanged,
    incomingStealth,
  };
}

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
      const next = cleanedEdit(input, current);
      const promptAlerts = reconcilePromptAlerts(
        current.promptAlerts,
        {
          company: next.company,
          title: next.title,
          department: current.department,
          place: next.place,
          posting: next.posting,
        },
        next.incomingStealth,
        next.postingChanged,
      );
      const row = yield* saveJob(db, {
        ...current,
        company: next.company,
        title: next.title,
        place: next.place,
        posting: next.posting,
        url,
        promptAlerts: [...promptAlerts],
        updatedAt: now,
      });
      return [jobChange(row)];
    }),
});
