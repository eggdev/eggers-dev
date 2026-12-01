import { must } from '@tools/github/github';
import type { Clock } from '@tools/github/github';
import type { Run } from '@tools/github/run';
import { waitForChecks } from '@tools/github/status';

type Review = {
  reviewDecision: string | null;
  mergeStateStatus: string;
  reviewRequests: Array<{ login?: string; slug?: string; name?: string }>;
  latestReviews: Array<{ author: { login: string }; state: string }>;
};

/**
 * Why GitHub still wants a person's review, or nothing. `pr merge` checks
 * this first, so a PR that needs a code owner's approval names the reviewer.
 */
function reviewProblem(number: string, pr: Review) {
  if (pr.reviewDecision === 'CHANGES_REQUESTED') {
    const who = pr.latestReviews
      .filter((review) => review.state === 'CHANGES_REQUESTED')
      .map((review) => `@${review.author.login}`);
    return `#${number} has changes requested by ${who.join(', ') || 'a reviewer'}. Address them, and ask in this session's thread for a new approval.`;
  }
  // A ruleset's code owner review leaves reviewDecision empty. GitHub then
  // reports the PR as blocked, with the code owners still requested.
  const blockedOnReview =
    pr.reviewDecision === null && pr.mergeStateStatus === 'BLOCKED' && pr.reviewRequests.length > 0;
  if (pr.reviewDecision === 'REVIEW_REQUIRED' || blockedOnReview) {
    const who = pr.reviewRequests.map((request) =>
      request.login ? `@${request.login}` : `the ${request.slug ?? request.name} team`,
    );
    return `#${number} needs an approving review from ${who.join(', ') || 'a code owner'} before it merges. Ask them in this session's thread.`;
  }
  return null;
}

/**
 * Merges a PR with a merge commit, once its checks pass. It refuses while
 * GitHub reports that the PR needs a review, and while a check fails. Returns
 * the exit code.
 */
export async function merge(
  run: Run,
  number: string,
  clock: Clock,
  timing: { timeout: number; interval: number },
) {
  const out = await must(run, [
    'gh',
    'pr',
    'view',
    number,
    '--json',
    'reviewDecision,mergeStateStatus,reviewRequests,latestReviews,state,mergeCommit,url',
  ]);
  const pr = JSON.parse(out) as Partial<Review> & {
    state?: string;
    mergeCommit?: { oid: string } | null;
    url?: string;
  };
  if (pr.state === 'MERGED' && pr.mergeCommit) {
    console.log(`#${number} is already merged as ${pr.mergeCommit.oid.slice(0, 7)}.`);
    return 0;
  }
  const problem = reviewProblem(number, {
    // gh prints an empty reviewDecision as an empty string.
    reviewDecision: pr.reviewDecision || null,
    mergeStateStatus: pr.mergeStateStatus ?? '',
    reviewRequests: pr.reviewRequests ?? [],
    latestReviews: pr.latestReviews ?? [],
  });
  if (problem) {
    throw new Error(`${problem}${pr.url ? ` The approve link: ${pr.url}/files` : ''}`);
  }
  const { status, code } = await waitForChecks(run, number, clock, timing);
  if (code === 2) {
    throw new Error(`#${number} still has pending checks after the timeout.`);
  }
  if (status.counts.fail > 0) {
    throw new Error(
      `#${number} has ${status.counts.fail} failed check(s). Fix them first: bun run pr failures ${number}`,
    );
  }
  await must(run, ['gh', 'pr', 'merge', number, '--merge']);
  const sha = await must(run, [
    'gh',
    'pr',
    'view',
    number,
    '--json',
    'mergeCommit',
    '--jq',
    '.mergeCommit.oid',
  ]);
  console.log(`Merged #${number} as ${sha.slice(0, 7)}.`);
  return 0;
}
