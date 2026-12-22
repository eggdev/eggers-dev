import * as Boards from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import * as CheckApplyGuide from '@repo/jobs/jobs/check-apply-guide';
import * as PullParts from '@repo/jobs/jobs/pull-parts';
import * as RateJob from '@repo/jobs/jobs/rate-job';
import * as BoardSummaries from '@repo/jobs/repo/board-summaries';
import * as Fits from '@repo/jobs/repo/fits';
import * as JobsModule from '@repo/jobs/repo/jobs';
import type { FitRow } from '@repo/jobs/repo/rows-fits';
import type { CompanyRow, JobRow } from '@repo/jobs/repo/rows-jobs';
import * as JobBoardsModule from '@repo/jobs/service/job-boards';
import type { Posting } from '@repo/jobs/service/postings';
import * as Publication from '@repo/jobs/service/publication.server';
import { BoardUnread } from '@repo/jobs/types/board-unread';
import * as DatabaseModule from '@repo/sync/service/database';
import * as Jobs3 from '@repo/sync/service/jobs';
import { Clock, Effect, Result } from 'effect';

function resolvedPostingRow(params: {
  readonly current: JobRow;
  readonly posting: Posting;
  readonly watched: CompanyRow | undefined;
  readonly board: Board;
  readonly holder: JobRow | undefined;
  readonly currentFit: FitRow | undefined;
  readonly readUrl: string | null | undefined;
  readonly updatedAt: Date;
}): JobRow {
  const { current, posting, watched, board, holder, currentFit, readUrl, updatedAt } = params;
  const key = Boards.postingKeyOf(board, posting.postingId);
  const fields = PullParts.boardFields(posting, current.url);
  const company = current.company || watched?.name || board.name;
  const title = current.title || posting.title;
  const department = fields.department || current.department;
  const place = current.place || posting.place;
  const postingText = current.posting || posting.posting;
  const hasPosting = current.posting === '';
  const promptAlerts = PromptGuard.reconcilePromptAlerts(
    current.promptAlerts,
    { company, title, department, place, posting: postingText },
    hasPosting ? (posting.stealthAlerts ?? []) : undefined,
    hasPosting,
    currentFit,
  );
  return {
    ...current,
    ...fields,
    company,
    title,
    place,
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
}

/**
 * Reads the one posting of a job that the owner added from a link, and
 * writes its title, place and text to the job, with the details the board
 * gives, such as the time it went up. A field the owner typed stays. The company is the one the owner typed, else the watched company
 * of the same board, else the name of the board. A posting that cannot be
 * read marks the job `failed` with its problem, and the owner fills the
 * fields by hand. Reading again gives the same job, so a retry is safe. A
 * posting that it read asks for a fit rating.
 */
export const readPosting = Jobs3.defineJob(
  Jobs.readPostingJob,
  (payload, { organizationId, commit }) =>
    Effect.gen(function* () {
      if (organizationId === null) {
        return;
      }
      const { jobId, readUrl } = payload;
      const db = yield* DatabaseModule.Database;
      const job = yield* JobsModule.findJob(db, organizationId, jobId);
      const board = job ? Boards.boardOf(readUrl || job.url) : undefined;
      if (!job || job.readState !== 'reading') {
        return;
      }
      const notPosting = new BoardUnread({
        problem: 'unreadable',
        detail: 'The link names no posting.',
      });
      const boards = yield* JobBoardsModule.JobBoards;
      const read = yield* (
        board && board.postingId !== ''
          ? BoardSummaries.pacedBoardRead(db, board.provider, boards.readPosting(board))
          : Effect.fail(notPosting)
      ).pipe(Effect.result);
      const watched = board
        ? (yield* JobsModule.companiesOf(db, organizationId)).find(
            (company) => company.boardUrl === Boards.boardUrlOf(board),
          )
        : undefined;
      const outbox = yield* Jobs3.Outbox;
      yield* Publication.jobCommit(
        organizationId,
        commit,
      )((tx) =>
        Effect.gen(function* () {
          const current = yield* JobsModule.findJob(tx, organizationId, jobId);
          if (!current || current.readState !== 'reading') {
            return [];
          }
          const updatedAt = new Date(yield* Clock.currentTimeMillis);
          if (Result.isFailure(read) || !board) {
            const readProblem = Result.isFailure(read) ? read.failure.problem : 'unreadable';
            return [
              JobsModule.jobChange(
                yield* JobsModule.saveJob(tx, {
                  ...current,
                  readState: 'failed',
                  readProblem,
                  updatedAt,
                }),
              ),
            ];
          }
          const posting = read.success;
          const key = Boards.postingKeyOf(board, posting.postingId);
          const holder = yield* JobsModule.findJobByPosting(tx, organizationId, key);
          const currentFit = yield* Fits.findFit(tx, organizationId, jobId);
          const row = resolvedPostingRow({
            current,
            posting,
            watched,
            board,
            holder,
            currentFit,
            readUrl,
            updatedAt,
          });
          if (row.posting.trim() !== '') {
            // A job read from its link is rated by itself, when the model and the bank allow it.
            yield* outbox.enqueue(
              tx,
              RateJob.rateJobs,
              { jobId, asked: false },
              { id: `jobs/rate:${organizationId}:${jobId}:read`, organizationId },
            );
          }
          yield* CheckApplyGuide.queueCompanyApplyCheck(
            tx,
            organizationId,
            { company: row.company, jobUrl: readUrl || row.url },
            outbox,
          );
          return [JobsModule.jobChange(yield* JobsModule.saveJob(tx, row))];
        }),
      );
    }),
);
