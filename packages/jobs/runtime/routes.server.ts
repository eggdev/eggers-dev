import { bankRecordsOf } from '@repo/bank/service/bank-records';
import { Actors } from '@repo/identity/service/actors';
import { Owner } from '@repo/identity/service/owner';
import type { BoardOpenings } from '@repo/jobs/contract/board-openings';
import * as BoardOpeningsModule from '@repo/jobs/contract/board-openings';
import * as BoardSummaries from '@repo/jobs/contract/board-summaries';
import * as Boards from '@repo/jobs/contract/boards';
import * as PublicResume from '@repo/jobs/contract/public-resume';
import * as Resume from '@repo/jobs/contract/resume';
import * as ResumePublication from '@repo/jobs/contract/resume-publication';
import * as BoardOpenings3 from '@repo/jobs/repo/board-openings';
import * as BoardSummariesModule from '@repo/jobs/repo/board-summaries';
import * as Jobs from '@repo/jobs/repo/jobs';
import * as Resumes from '@repo/jobs/repo/resumes';
import * as DirectoryBoardsModule from '@repo/jobs/service/directory-boards';
import * as JobBoardsModule from '@repo/jobs/service/job-boards';
import * as Publication from '@repo/jobs/service/publication.server';
import { profileRecordOf } from '@repo/profile/service/profile-records';
import * as DatabaseModule from '@repo/sync/service/database';
import * as Routes from '@repo/sync/service/routes';
import { Clock, Effect } from 'effect';
import { HttpServerResponse } from 'effect/http';

const headers = { 'cache-control': 'private, no-store' };

/** Reads one public board on demand without importing the postings into the owner's Jobs. */
export const readBoardOpeningsRoute = Routes.defineRoute(
  BoardOpeningsModule.readBoardOpenings,
  (request) =>
    Effect.gen(function* () {
      const actor = yield* (yield* Actors).fromHeaders(request.headers);
      const url = new URL(request.url, 'http://studio.local').searchParams.get('url') ?? '';
      const board = Boards.boardOf(url);
      if (!board || url !== Boards.boardUrlOf(board)) {
        return HttpServerResponse.jsonUnsafe(
          { reason: 'Choose a supported company board.' },
          { status: 400, headers },
        );
      }
      const db = yield* DatabaseModule.Database;
      const boards = yield* JobBoardsModule.JobBoards;
      const directoryBoards = yield* DirectoryBoardsModule.DirectoryBoards;
      const dirMeta = DirectoryBoardsModule.directoryMetaByBoardId(directoryBoards).get(
        BoardSummaries.boardSummaryKeyOf(board),
      );
      return yield* Effect.gen(function* () {
        const { startedAt, postings } = yield* BoardSummariesModule.pacedBoardRead(
          db,
          board.provider,
          Effect.gen(function* () {
            const readStartedAt = yield* BoardSummariesModule.nextBoardReadMillis(db);
            const readPostings = yield* boards.readBoard(board);
            return { startedAt: readStartedAt, postings: readPostings };
          }),
        );
        const now = Math.max(yield* Clock.currentTimeMillis, startedAt);
        const checkedAt = new Date(startedAt).toISOString();
        const activePostings = BoardOpenings3.dedupeActiveOpenings(postings, now);
        const summary = BoardSummaries.summarizeOpenings(
          BoardSummaries.boardSummaryKeyOf(board),
          url,
          activePostings,
          checkedAt,
          now,
        );
        yield* Publication.commitAsSystem(
          actor.organizationId,
          `jobs/board-summary:${summary.id}:${startedAt}:${summary.totalOpenings}:${summary.sweOpenings}:${summary.newestPostedAt}`,
          (tx) =>
            Effect.gen(function* () {
              const row = yield* BoardSummariesModule.saveBoardSummary(
                tx,
                BoardSummariesModule.boardSummaryToRow(summary, actor.organizationId),
              );
              if (!row) {
                return [];
              }
              const watchedName = dirMeta?.company
                ? ''
                : ((yield* Jobs.companiesOf(tx, actor.organizationId)).find(
                    (company) => company.boardUrl.toLowerCase() === url.toLowerCase(),
                  )?.name ?? '');
              yield* BoardOpenings3.replaceBoardOpenings(tx, {
                organizationId: actor.organizationId,
                board,
                boardUrl: url,
                companyName: dirMeta?.company || watchedName || board.name,
                openings: activePostings,
                checkedAt: new Date(startedAt),
                now,
              });
              const changes = [BoardSummariesModule.boardSummaryChange(row)];
              const indexChange = yield* BoardOpenings3.refreshBoardIndex(
                tx,
                actor.organizationId,
                new Date(now),
              );
              if (indexChange) {
                changes.push(indexChange);
              }
              return changes;
            }),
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
              ({
                postingId: id,
                title,
                place,
                department,
                workplace,
                postedAt,
                pay,
                url: link,
              }) => ({
                id,
                title,
                place,
                department,
                workplace,
                postedAt,
                pay,
                url: link || Boards.postingUrlOf(board, id),
              }),
            ),
        };
        return HttpServerResponse.jsonUnsafe(body, { headers });
      }).pipe(
        Effect.catchTag('BoardUnread', ({ problem }) =>
          Effect.succeed(
            HttpServerResponse.jsonUnsafe(
              { reason: Boards.problemSentences[problem] },
              { status: 502, headers },
            ),
          ),
        ),
      );
    }),
);

const publicHeaders = { 'cache-control': 'no-store' };

/** The visitor's general resume, projected anew on every read. No owner session is needed. */
export const readPublicResumeRoute = Routes.defineRoute(PublicResume.readPublicResume, (request) =>
  Effect.gen(function* () {
    const organizationId = yield* (yield* Owner).organizationOf(request.headers);
    const db = yield* DatabaseModule.Database;
    const resume = yield* Resumes.findResume(db, organizationId, Resume.generalResumeId);
    const profile = yield* profileRecordOf(db, organizationId);
    if (resume?.state !== 'ready' || !profile?.name.trim()) {
      return HttpServerResponse.jsonUnsafe({ resume: null }, { headers: publicHeaders });
    }
    const bank = yield* bankRecordsOf(db, organizationId);
    return HttpServerResponse.jsonUnsafe(
      {
        resume: ResumePublication.publicResumeOf(
          resume,
          ResumePublication.publicResumeSourcesOf(bank, profile),
        ),
      },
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
