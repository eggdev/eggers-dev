import type { Job } from '@repo/jobs/contract/jobs';

/**
 * Signals of possibly stale/evergreen or repeatedly re-listed postings derived
 * honestly from stored board timestamps and board relist transitions.
 */

export const stalePostingDays = 60;
const dayMs = 24 * 60 * 60 * 1000;

export type GhostSignal = {
  readonly kind: 'reposted' | 'stale';
  readonly label: string;
  readonly detail: string;
};

/**
 * Returns a quiet warning when a board posting repeatedly disappeared and
 * reappeared (`repostCount >= 2`) or has been open past 60 days while active.
 */
export function ghostSignalOf(
  job: Pick<Job, 'listed' | 'postedAt' | 'stage' | 'repostCount'>,
  now: number,
): GhostSignal | null {
  const repostCount = job.repostCount ?? 0;
  if (repostCount >= 2) {
    return {
      kind: 'reposted',
      label: 'Reposted',
      detail: `Re-listed ${repostCount} times after leaving its job board.`,
    };
  }
  if (!job.listed || (job.stage !== 'Found' && job.stage !== 'Saved') || !job.postedAt) {
    return null;
  }
  const posted = Date.parse(job.postedAt);
  if (Number.isNaN(posted)) {
    return null;
  }
  const days = Math.floor((now - posted) / dayMs);
  if (days < stalePostingDays) {
    return null;
  }
  return {
    kind: 'stale',
    label: `Open ${stalePostingDays}d+`,
    detail: `Posted ${days} days ago on its board and still active; verify before investing time.`,
  };
}
