import { Schema } from 'effect';

/**
 * The reasons a model call can fail, in the words a screen turns into a
 * sentence:
 *
 * - `not-connected`: no provider, binding or key is set, so nothing was called;
 * - `refused`: the model declined the request;
 * - `too-long`: the answer did not fit in its token limit;
 * - `busy`: the API is rate limited, overloaded or out of its daily allocation;
 * - `no-answer`: the API did not answer, or failed on its side;
 * - `key-refused`: the API refused the key, the account or its permissions;
 * - `rejected`: the API rejected the request itself;
 * - `unreadable`: the answer was not in the shape that was asked for;
 * - `over-budget`: this month's model spend reached its budget, so nothing was called.
 */
const modelProblems = [
  'not-connected',
  'refused',
  'too-long',
  'busy',
  'no-answer',
  'key-refused',
  'rejected',
  'unreadable',
  'over-budget',
] as const;
export type ModelProblem = (typeof modelProblems)[number];

/**
 * A model call that gave no usable answer. `detail` is a sentence for the
 * log, such as an HTTP status. It never holds the prompt or the answer,
 * since both hold the owner's career information.
 */
export class ModelFailed extends Schema.TaggedError<ModelFailed>()('ModelFailed', {
  problem: Schema.Literals(modelProblems),
  detail: Schema.String,
}) {}
