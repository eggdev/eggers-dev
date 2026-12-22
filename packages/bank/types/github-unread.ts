import { Schema } from 'effect';

/**
 * Why a GitHub repository could not be read before mining, in plain categories
 * that the route maps to HTTP status codes and owner-facing sentences.
 */
const githubProblems = [
  'invalid-repo',
  'not-found',
  'forbidden',
  'rate-limited',
  'no-answer',
  'unreadable',
  'empty-repo',
  'no-author-commits',
] as const;

export type GithubProblem = (typeof githubProblems)[number];

/** Owner-facing copy for each GitHub collection failure. */
export const githubProblemSentences: globalThis.Record<GithubProblem, string> = {
  'invalid-repo': 'Enter a GitHub repository as owner/repo or https://github.com/owner/repo.',
  'not-found':
    'That GitHub repository was not found, or it is private and the API has no GITHUB_TOKEN configured.',
  forbidden:
    'GitHub refused access to that repository. Check that GITHUB_TOKEN can read its contents.',
  'rate-limited':
    'GitHub rate-limited the request. Try again shortly, or configure GITHUB_TOKEN on the API.',
  'no-answer': 'GitHub did not answer in time. Try again shortly.',
  unreadable: 'GitHub returned an unexpected response while reading that repository.',
  'empty-repo': 'That repository has no readable source files or manifests to mine.',
  'no-author-commits':
    'No commits on the default branch matched that author filter. Check the handle/email or clear the filter.',
};

export class GithubUnread extends Schema.TaggedError<GithubUnread>()('GithubUnread', {
  problem: Schema.Literals(githubProblems),
  detail: Schema.String,
}) {}
