import { bankRecordsOf } from '@repo/bank/service/bank-records';
import { Actors } from '@repo/identity/service/actors';
import { Owner } from '@repo/identity/service/owner';
import type { BoardOpenings } from '@repo/jobs/contract/board-openings';
import { readBoardOpenings } from '@repo/jobs/contract/board-openings';
import { boardSummaryKeyOf, summarizeOpenings } from '@repo/jobs/contract/board-summaries';
import { boardOf, boardUrlOf, postingUrlOf, problemSentences } from '@repo/jobs/contract/boards';
import { readPublicResume } from '@repo/jobs/contract/public-resume';
import { generalResumeId } from '@repo/jobs/contract/resume';
import { publicResumeOf, publicResumeSourcesOf } from '@repo/jobs/contract/resume-publication';
import {
  boardSummaryChange,
  boardSummaryToRow,
  saveBoardSummary,
} from '@repo/jobs/repo/board-summaries';
import { findResume } from '@repo/jobs/repo/resumes';
import { JobBoards } from '@repo/jobs/service/job-boards';
import { profileRecordOf } from '@repo/profile/service/profile-records';
import { Database } from '@repo/sync/service/database';
import { defineRoute } from '@repo/sync/service/routes';
import { commitAsSystem } from '@repo/sync/service/system-write';
import { Clock, Effect } from 'effect';
import { HttpServerResponse } from 'effect/http';

const headers = { 'cache-control': 'private, no-store' };

/** Reads one public board on demand without importing the postings into the owner's Jobs. */
export const readBoardOpeningsRoute = defineRoute(readBoardOpenings, (request) =>
  Effect.gen(function* () {
    const actor = yield* (yield* Actors).fromHeaders(request.headers);
    const url = new URL(request.url, 'http://studio.local').searchParams.get('url') ?? '';
    const board = boardOf(url);
    if (!board || url !== boardUrlOf(board)) {
      return HttpServerResponse.jsonUnsafe(
        { reason: 'Choose a supported company board.' },
        { status: 400, headers },
      );
    }
    const boards = yield* JobBoards;
    return yield* Effect.gen(function* () {
      const postings = yield* boards.readBoard(board);
      const now = yield* Clock.currentTimeMillis;
      const checkedAt = new Date(now).toISOString();
      const summary = summarizeOpenings(boardSummaryKeyOf(board), url, postings, checkedAt, now);
      yield* commitAsSystem(
        actor.organizationId,
        `jobs/board-summary:${summary.id}:${now}:${summary.totalOpenings}:${summary.sweOpenings}:${summary.newestPostedAt}`,
        (tx) =>
          saveBoardSummary(tx, boardSummaryToRow(summary, actor.organizationId)).pipe(
            Effect.map((row) => (row ? [boardSummaryChange(row)] : [])),
          ),
      ).pipe(
        Effect.catchCause((cause) =>
          Effect.logWarning(`Could not save board summary for ${url}`, cause),
        ),
      );
      const body: BoardOpenings = {
        checkedAt,
        openings: postings
          .filter((posting) => !posting.closesAt || Date.parse(posting.closesAt) > now)
          .map(
            ({ postingId: id, title, place, department, workplace, postedAt, pay, url: link }) => ({
              id,
              title,
              place,
              department,
              workplace,
              postedAt,
              pay,
              url: link || postingUrlOf(board, id),
            }),
          ),
      };
      return HttpServerResponse.jsonUnsafe(body, { headers });
    }).pipe(
      Effect.catchTag('BoardUnread', ({ problem }) =>
        Effect.succeed(
          HttpServerResponse.jsonUnsafe(
            { reason: problemSentences[problem] },
            { status: 502, headers },
          ),
        ),
      ),
    );
  }),
);

const publicHeaders = { 'cache-control': 'no-store' };

/** The visitor's general resume, projected anew on every read. No owner session is needed. */
export const readPublicResumeRoute = defineRoute(readPublicResume, (request) =>
  Effect.gen(function* () {
    const organizationId = yield* (yield* Owner).organizationOf(request.headers);
    const db = yield* Database;
    const resume = yield* findResume(db, organizationId, generalResumeId);
    const profile = yield* profileRecordOf(db, organizationId);
    if (resume?.state !== 'ready' || !profile?.name.trim()) {
      return HttpServerResponse.jsonUnsafe({ resume: null }, { headers: publicHeaders });
    }
    const bank = yield* bankRecordsOf(db, organizationId);
    return HttpServerResponse.jsonUnsafe(
      { resume: publicResumeOf(resume, publicResumeSourcesOf(bank, profile)) },
      { headers: publicHeaders },
    );
  }).pipe(
    Effect.catchCause((cause) =>
      Effect.logError('The public resume could not be read.', cause).pipe(
        Effect.as(HttpServerResponse.empty({ status: 503, headers: publicHeaders })),
      ),
    ),
  ),
);
