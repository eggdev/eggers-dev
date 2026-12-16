import { Schema } from 'effect';

/**
 * The reasons a rapid decision call can fail, in the words a server logs or
 * turns into a problem:
 *
 * - `not-connected`: `DECISION_PROVIDER` is `off` or no Laya transport is set;
 * - `busy`: the container or upstream returned 429 or 503;
 * - `no-answer`: the transport failed or timed out;
 * - `rejected`: the request failed validation (400, 413, 422);
 * - `unreadable`: the response was not valid JSON or missed requested answers.
 */
const decisionProblems = ['not-connected', 'busy', 'no-answer', 'rejected', 'unreadable'] as const;
export type DecisionProblem = (typeof decisionProblems)[number];

/**
 * A decision model call that gave no usable answer. `detail` names only the
 * HTTP status or failure kind, never prompts, postings or answers.
 */
export class DecisionFailed extends Schema.TaggedError<DecisionFailed>()('DecisionFailed', {
  problem: Schema.Literals(decisionProblems),
  detail: Schema.String,
}) {}
