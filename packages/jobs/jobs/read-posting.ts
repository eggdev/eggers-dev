import { boardOf, boardUrlOf, postingKeyOf } from '@repo/jobs/contract/boards';
import { readPostingJob } from '@repo/jobs/contract/jobs';
import { reconcilePromptAlerts } from '@repo/jobs/contract/prompt-guard';
import { boardFields } from '@repo/jobs/jobs/pull-parts';
import { rateJobs } from '@repo/jobs/jobs/rate-job';
import { companiesOf, findJob, findJobByPosting, jobChange, saveJob } from '@repo/jobs/repo/jobs';
import { JobBoards } from '@repo/jobs/service/job-boards';
import { BoardUnread } from '@repo/jobs/types/board-unread';
import { Database } from '@repo/sync/service/database';
import { Outbox, defineJob } from '@repo/sync/service/jobs';
import { Clock, Effect } from 'effect';

/**
 * Reads the one posting of a job that the owner added from a link, and
 * writes its title, place and text to the job, with the details the board
 * gives, such as the time it went up. A field the owner typed stays. The company is the one the owner typed, else the watched company
 * of the same board, else the name of the board. A posting that cannot be
 * read marks the job `failed` with its problem, and the owner fills the
 * fields by hand. Reading again gives the same job, so a retry is safe. A
 * posting that it read asks for a fit rating.
 */
export const readPosting = defineJob(readPostingJob, (payload, { organizationId, commit }) =>
  Effect.gen(function* () {
    if (organizationId === null) {
      return;
    }
    const { jobId, readUrl } = payload;
    const db = yield* Database;
    const job = yield* findJob(db, organizationId, jobId);
    const board = job ? boardOf(readUrl || job.url) : undefined;
    if (!job || job.readState !== 'reading') {
      return;
    }
    const notPosting = new BoardUnread({
      problem: 'unreadable',
      detail: 'The link names no posting.',
    });
    const read = yield* (
      board && board.postingId !== ''
        ? (yield* JobBoards).readPosting(board)
        : Effect.fail(notPosting)
    ).pipe(Effect.result);
    const watched = board
      ? (yield* companiesOf(db, organizationId)).find(
          (company) => company.boardUrl === boardUrlOf(board),
        )
      : undefined;
    const outbox = yield* Outbox;
    yield* commit((tx) =>
      Effect.gen(function* () {
        const current = yield* findJob(tx, organizationId, jobId);
        if (!current || current.readState !== 'reading') {
          return [];
        }
        const updatedAt = new Date(yield* Clock.currentTimeMillis);
        if (read._tag === 'Failure' || !board) {
          const readProblem = read._tag === 'Failure' ? read.failure.problem : 'unreadable';
          return [
            jobChange(
              yield* saveJob(tx, { ...current, readState: 'failed', readProblem, updatedAt }),
            ),
          ];
        }
        const posting = read.success;
        const key = postingKeyOf(board, posting.postingId);
        const holder = yield* findJobByPosting(tx, organizationId, key);
        const fields = boardFields(posting, current.url);
        const company = current.company || watched?.name || board.name;
        const title = current.title || posting.title;
        const postingText = current.posting || posting.posting;
        const promptAlerts = reconcilePromptAlerts(
          current.promptAlerts,
          { company, title, posting: postingText },
          current.posting === '' ? (posting.stealthAlerts ?? []) : undefined,
          current.posting === '',
        );
        const row = {
          ...current,
          ...fields,
          company,
          title,
          place: current.place || posting.place,
          posting: postingText,
          url: readUrl ? current.url : fields.url,
          // Another job may hold the posting already; then this one stays a job of its own.
          postingKey: holder && holder.id !== current.id ? '' : key,
          companyId: watched?.id ?? '',
          readState: 'done',
          readProblem: '',
          promptAlerts: [...promptAlerts],
          updatedAt,
        };
        if (row.posting.trim() !== '') {
          // A job read from its link is rated by itself, when the model and the bank allow it.
          yield* outbox.enqueue(
            tx,
            rateJobs,
            { jobId, asked: false },
            { id: `jobs/rate:${organizationId}:${jobId}:read`, organizationId },
          );
        }
        return [jobChange(yield* saveJob(tx, row))];
      }),
    );
  }),
);
