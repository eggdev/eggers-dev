import { Schema } from 'effect';

const pangramProblems = ['key-refused', 'busy', 'no-answer', 'rejected', 'unreadable'] as const;
export type PangramProblem = (typeof pangramProblems)[number];

/**
 * Why a Pangram human-written verification call could not complete. Each
 * `problem` maps directly to `FitProblem` so `write-resume` fails closed
 * without losing existing resume lines.
 */
export class PangramFailed extends Schema.TaggedError<PangramFailed>()('PangramFailed', {
  problem: Schema.Literals(pangramProblems),
  detail: Schema.String,
}) {}
