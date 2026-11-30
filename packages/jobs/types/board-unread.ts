import { Schema } from 'effect';

/**
 * A job board that the server could not read. `problem` says why, in the
 * words of the contract: the board did not answer, its link no longer
 * exists, or it sent something the studio cannot read. `detail` is the
 * sentence for the log, such as the HTTP status.
 */
export class BoardUnread extends Schema.TaggedError<BoardUnread>()('BoardUnread', {
  problem: Schema.Literals(['no-answer', 'gone', 'unreadable']),
  detail: Schema.String,
}) {}
