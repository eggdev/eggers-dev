import { Actors } from '@repo/identity/service/actors';
import type { BoardOpenings } from '@repo/jobs/contract/board-openings';
import { boardOf, boardUrlOf, problemSentences } from '@repo/jobs/contract/boards';
import { readBoardOpenings } from '@repo/jobs/contract/jobs';
import { JobBoards } from '@repo/jobs/service/job-boards';
import { defineRoute } from '@repo/sync/service/routes';
import { Clock, Effect } from 'effect';
import { HttpServerResponse } from 'effect/http';

const headers = { 'cache-control': 'private, no-store' };

/** Reads one public board on demand without importing the postings into the owner's Jobs. */
export const readBoardOpeningsRoute = defineRoute(readBoardOpenings, (request) =>
  Effect.gen(function* () {
    yield* (yield* Actors).fromHeaders(request.headers);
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
      const body: BoardOpenings = {
        checkedAt: new Date(now).toISOString(),
        openings: postings
          .filter((posting) => !posting.closesAt || Date.parse(posting.closesAt) > now)
          .map(({ postingId: id, title, place, department, workplace, postedAt, url: link }) => ({
            id,
            title,
            place,
            department,
            workplace,
            postedAt,
            url:
              link ||
              `${url}/${board.provider === 'greenhouse' ? 'jobs/' : ''}${encodeURIComponent(id)}`,
          })),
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
