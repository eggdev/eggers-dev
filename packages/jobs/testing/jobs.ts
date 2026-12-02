import { SyncGroupsFromAccess } from '@repo/access/service/access';
import { accessTables } from '@repo/access/testing/access';
import { bankContract } from '@repo/bank/contract/bank';
import { bankTables } from '@repo/bank/testing/bank';
import { boardOf } from '@repo/jobs/contract/boards';
import type { Board } from '@repo/jobs/contract/boards';
import { jobsContract } from '@repo/jobs/contract/jobs';
import { migrateJobs } from '@repo/jobs/runtime/server.server';
import { JobBoards } from '@repo/jobs/service/job-boards';
import { onePostingOf, postingsOf } from '@repo/jobs/service/postings';
import { BoardUnread } from '@repo/jobs/types/board-unread';
import type { Model } from '@repo/model/service/model';
import { ModelNotConnected } from '@repo/model/testing/model';
import { profileContract } from '@repo/profile/contract/profile';
import { profileTables } from '@repo/profile/testing/profile';
import { eventLog } from '@repo/sync/service/event-log';
import { OutboxLive } from '@repo/sync/service/jobs';
import { DatabaseTest } from '@repo/sync/testing/database';
import { Effect, Layer } from 'effect';

/**
 * Invented job boards for tests. Each board answers the JSON of its
 * provider's API, which the real parsers read, or one problem. A test
 * changes a board between two pulls, such as a posting that leaves it. No
 * test calls the network.
 */
export type FakeBoards = {
  /** Sets what the board of a link answers: the JSON of its provider, or a problem. */
  readonly answer: (link: string, json: unknown) => void;
  readonly fail: (link: string, problem: BoardUnread['problem']) => void;
  /** How many reads each board had, by link. */
  readonly reads: Map<string, number>;
};

const keyOf = (board: Board) => `${board.provider}:${board.eu ? 'eu:' : ''}${board.name}`;

function boardKey(link: string) {
  const board = boardOf(link);
  if (!board) {
    throw new Error(`The link ${link} names no supported board.`);
  }
  return keyOf(board);
}

/** A set of invented boards, empty until a test answers one. An unknown board is gone. */
export function fakeBoards(): FakeBoards & { readonly layer: Layer.Layer<JobBoards> } {
  const answers = new Map<string, { json: unknown } | { problem: BoardUnread['problem'] }>();
  const reads = new Map<string, number>();
  const jsonOf = (board: Board): Effect.Effect<unknown, BoardUnread> => {
    const key = keyOf(board);
    reads.set(key, (reads.get(key) ?? 0) + 1);
    const answer = answers.get(key);
    if (!answer) {
      return Effect.fail(new BoardUnread({ problem: 'gone', detail: `No fake board ${key}.` }));
    }
    return 'problem' in answer
      ? Effect.fail(
          new BoardUnread({ problem: answer.problem, detail: `The fake board ${key} fails.` }),
        )
      : Effect.succeed(answer.json);
  };
  const unreadable = new BoardUnread({
    problem: 'unreadable',
    detail: 'Not the shape of the API.',
  });
  return {
    answer: (link, json) => answers.set(boardKey(link), { json }),
    fail: (link, problem) => answers.set(boardKey(link), { problem }),
    reads,
    layer: Layer.succeed(JobBoards)({
      readBoard: (board) =>
        jsonOf(board).pipe(
          Effect.flatMap((json) => {
            const postings = postingsOf(board, json);
            return postings ? Effect.succeed(postings) : Effect.fail(unreadable);
          }),
        ),
      readPosting: (board) =>
        jsonOf(board).pipe(
          Effect.flatMap((json) => {
            // A fake board holds the whole board, so one posting is the one with its ID.
            const posting =
              board.provider === 'ashby'
                ? onePostingOf(board, json)
                : postingsOf(board, json)?.find((item) => item.postingId === board.postingId);
            return posting ? Effect.succeed(posting) : Effect.fail(unreadable);
          }),
        ),
    }),
  };
}

/** Job boards that hold nothing: each one is gone. The API test server uses it by default. */
export const JobBoardsTest = (boards = fakeBoards()) => boards.layer;

/**
 * A fresh in-memory database with the jobs, bank and profile tables, the `SyncGroups`
 * seam that the access rule of a server change reads, the outbox, the event
 * log that a job commits through, the invented boards and a model. The model
 * is not connected unless a test passes a fake one from `@repo/model`.
 */
export const JobsTest = (boards = fakeBoards(), model: Layer.Layer<Model> = ModelNotConnected) =>
  Layer.provideMerge(
    Layer.mergeAll(eventLog([jobsContract, bankContract, profileContract]), boards.layer, model),
    Layer.provideMerge(
      Layer.mergeAll(SyncGroupsFromAccess, OutboxLive),
      DatabaseTest(accessTables, bankTables, profileTables, migrateJobs),
    ),
  );
