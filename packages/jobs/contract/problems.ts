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
