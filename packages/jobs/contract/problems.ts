import type { ModelProblem } from '@repo/model/types/model-failed';

/**
 * Why the studio could not rate a job or write its resume, or '' for a run
 * that worked. The first three stop a run before the model call. The rest are
 * the problems of a model call that failed, as `@repo/model` names them, and
 * an answer the server could not use.
 */
const modelProblems = ['refused', 'too-long', 'busy', 'no-answer', 'key-refused'] as const;
export const fitProblems = [
  ...(['', 'not-connected', 'empty-bank', 'no-posting'] as const),
  ...modelProblems,
  ...(['rejected', 'unreadable'] as const),
] as const;
export type FitProblem = (typeof fitProblems)[number];

/**
 * The stored problem of a model call that failed. A month whose model budget
 * is spent stores `busy`, a value every installed build reads; the studio
 * names the budget for a `busy` run while the month is spent.
 */
export const fitProblemOf = (problem: ModelProblem): Exclude<FitProblem, ''> =>
  problem === 'over-budget' ? 'busy' : problem;
