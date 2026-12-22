import * as Boards from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import * as Dedupe from '@repo/jobs/contract/dedupe';
import type { Keyed } from '@repo/jobs/contract/dedupe';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import * as Resume from '@repo/jobs/contract/resume';
import * as RateJob from '@repo/jobs/jobs/rate-job';
import { readPosting } from '@repo/jobs/jobs/read-posting';
import * as Dismissed from '@repo/jobs/repo/dismissed';
import * as JobsModule from '@repo/jobs/repo/jobs';
import * as Screened from '@repo/jobs/repo/screened';
import * as Sources from '@repo/jobs/repo/sources';
import * as TriageDigest from '@repo/jobs/repo/triage-digest';
import * as HtmlStealth from '@repo/jobs/service/html-stealth';
import * as Publication from '@repo/jobs/service/publication.server';
import type { SqlDatabase } from '@repo/sync/service/database';
import * as Jobs3 from '@repo/sync/service/jobs';
import { Clock, Effect } from 'effect';

/** The fields the owner typed, trimmed, with '' for each one left out. */
function typedOf(input: {
  readonly company?: string | null;
  readonly title?: string | null;
  readonly place?: string | null;
  readonly posting?: string | null;
}) {
  return {
    company: input.company?.trim() ?? '',
    title: input.title?.trim() ?? '',
    place: input.place?.trim() ?? '',
    posting: input.posting?.trim() ?? '',
  };
}

function linkProblem(url: string, readUrl: string | undefined, board: Board | undefined) {
  if (url && !Boards.isWebAddress(url)) {
    return 'The link is not a web address. Paste the whole link, with https://.';
  }
  if (readUrl && (!board?.postingId || readUrl !== Boards.postingUrlOf(board, board.postingId))) {
    return 'Choose a posting on a supported company board.';
  }
  return null;
}

function holdsPosting(
  db: SqlDatabase,
  organizationId: string,
  posting: Keyed,
  matchByName: boolean,
) {
  if (matchByName) {
    return Sources.jobKeysOf(db, organizationId).pipe(
      Effect.map((jobs) => Dedupe.jobIndexOf(jobs).holds(posting)),
    );
  }
  return JobsModule.findJobByPosting(db, organizationId, posting.postingKey).pipe(
    Effect.map(Boolean),
  );
}

/** Extracts visible fields and stealth alerts for newly added typed/pasted job fields. */
function cleanedAddedFields(raw: {
  readonly company: string;
  readonly title: string;
  readonly place: string;
  readonly posting: string;
}) {
  const company = HtmlStealth.extractPastedHtml(raw.company, Jobs.jobsLimits.company);
  const title = HtmlStealth.extractPastedHtml(raw.title, Jobs.jobsLimits.title);
  const place = HtmlStealth.extractPastedHtml(raw.place, Jobs.jobsLimits.place);
  const posting = HtmlStealth.extractPastedHtml(raw.posting, Jobs.jobsLimits.posting);
  const typed = {
    company: company.text.replaceAll('\n', ' ').trim(),
    title: title.text.replaceAll('\n', ' ').trim(),
    place: place.text.replaceAll('\n', ' ').trim(),
    posting: posting.text,
  };
  const stealth = PromptGuard.mergePromptAlerts(
    company.alerts,
    title.alerts,
    place.alerts,
    posting.alerts,
  );
  const promptAlerts = [
    ...PromptGuard.reconcilePromptAlerts([], typed, stealth.length > 0 ? stealth : undefined),
  ];
  const shouldRate =
    typed.posting !== '' ||
    promptAlerts.some((alert) => alert.kind === 'hidden-html' || alert.kind === 'hidden-unicode');
  return { typed, promptAlerts, shouldRate };
}

function clearScreenedAndRefreshDigest(
  db: SqlDatabase,
  organizationId: string,
  postingKey: string,
  screenedKey: string,
  url: string,
  meta: { readonly company: string; readonly title: string },
  now: Date,
) {
  return Effect.gen(function* () {
    const exactKey = screenedKey || postingKey;
    let unscreened = false;
    if (postingKey !== '' && postingKey !== exactKey) {
      yield* Dismissed.undismissPosting(db, organizationId, postingKey);
    }
    if (exactKey !== '') {
      yield* Dismissed.undismissPosting(db, organizationId, exactKey);
      unscreened = yield* Screened.unscreenPosting(db, organizationId, exactKey);
    } else if (url !== '') {
      unscreened = yield* Screened.unscreenByUrl(db, organizationId, url, meta);
    }
    return unscreened ? yield* TriageDigest.refreshTriageDigest(db, organizationId, now) : [];
  });
}

function enqueueAddedFollowUp(
  outbox: Jobs3.Outbox['Service'],
  db: SqlDatabase,
  organizationId: string,
  jobId: string,
  read: boolean,
  readUrl: string | undefined,
  shouldRate: boolean,
) {
  return Effect.gen(function* () {
    if (!read && shouldRate) {
      // A job the owner types is rated by itself, when the model and the bank allow it.
      yield* outbox.enqueue(
        db,
        RateJob.rateJobs,
        { jobId, asked: false },
        { id: `jobs/rate:${organizationId}:${jobId}:added`, organizationId },
      );
    }
    if (read) {
      yield* outbox.enqueue(
        db,
        readPosting,
        { jobId, ...(readUrl === undefined ? {} : { readUrl }) },
        { id: `jobs/read-posting:${organizationId}:${jobId}`, organizationId },
      );
    }
  });
}

/**
 * Adds a job by hand. A link to one posting on a supported board makes a job
 * that the server reads after the commit; any other job holds what the owner
 * typed. The server decides which by the link itself. It refuses a link that
 * is not a web address, a typed job with no title and no company, and a
 * posting that is in the list already.
 */
export const addJobServer = Publication.serverChange(Jobs.addJob, {
  run: (input, { db, actor, refuse }) =>
    Effect.gen(function* () {
      if (input.id === Resume.generalResumeId) {
        return yield* refuse('invalid-value', 'This ID is reserved for the general resume.');
      }
      const { organizationId } = actor;
      const readUrl = input.readUrl?.trim();
      const url = input.url.trim() || readUrl || '';
      const board = Boards.boardOf(readUrl || url);
      const problem = linkProblem(url, readUrl, board);
      if (problem) {
        return yield* refuse('invalid-value', problem);
      }
      const read = board !== undefined && board.postingId !== '';
      const { typed, promptAlerts, shouldRate } = cleanedAddedFields(typedOf(input));
      if (!read && typed.company === '' && typed.title === '') {
        return yield* refuse('invalid-value', 'Type the title or the company of the job.');
      }
      const postingKey = read ? Boards.postingKeyOf(board, board.postingId) : '';
      if (
        postingKey !== '' &&
        (yield* holdsPosting(
          db,
          organizationId,
          { ...typed, postingKey },
          Boolean(readUrl && input.matchByName),
        ))
      ) {
        return yield* refuse('invalid-value', 'This job is in your list already.');
      }
      const now = new Date(yield* Clock.currentTimeMillis);
      const digestChanges = yield* clearScreenedAndRefreshDigest(
        db,
        organizationId,
        postingKey,
        input.screenedKey?.trim() ?? '',
        url,
        { company: typed.company, title: typed.title },
        now,
      );
      const row = yield* JobsModule.saveJob(db, {
        ...JobsModule.unappliedJob,
        id: input.id,
        organizationId,
        ...typed,
        url,
        source: read ? 'link' : 'typed',
        postingKey,
        companyId: '',
        stage: 'Found',
        listed: true,
        readState: read ? 'reading' : 'done',
        readProblem: '',
        promptAlerts,
        foundAt: now,
        updatedAt: now,
      });
      yield* enqueueAddedFollowUp(
        yield* Jobs3.Outbox,
        db,
        organizationId,
        input.id,
        read,
        readUrl,
        shouldRate,
      );
      return [JobsModule.jobChange(row), ...digestChanges];
    }),
});
