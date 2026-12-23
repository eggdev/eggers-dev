import type { Stage } from '@repo/jobs/contract/applications';

export type JobFilter = {
  readonly id: string;
  readonly label: string;
  readonly stage?: Stage;
  readonly flagged?: boolean;
};

export const jobFilters: ReadonlyArray<JobFilter> = [
  { id: 'all', label: 'All' },
  { id: 'found', label: 'Found', stage: 'Found' },
  { id: 'saved', label: 'Saved', stage: 'Saved' },
  { id: 'applied', label: 'Applied', stage: 'Applied' },
  { id: 'interviewing', label: 'Interviewing', stage: 'Interviewing' },
  { id: 'flagged', label: 'Flagged', flagged: true },
  { id: 'closed', label: 'Closed', stage: 'Closed' },
];

const hour = 60 * 60 * 1000;
const minute = 60_000;

/**
 * How long ago a time was, short at any age so it fits the end of a list
 * row: "just now", "35m ago", "5h ago", "12d ago", "3mo ago", "2y ago". A
 * time a little ahead of the clock reads as now.
 */
function agoOf(time: number, now: number): string {
  const age = Math.max(0, now - time);
  const days = Math.floor(age / (24 * hour));
  if (age < minute) {
    return 'just now';
  }
  if (age < hour) {
    return `${Math.floor(age / minute)}m ago`;
  }
  if (days < 1) {
    return `${Math.floor(age / hour)}h ago`;
  }
  if (days < 60) {
    return `${days}d ago`;
  }
  return days < 365 ? `${Math.floor(days / 30)}mo ago` : `${Math.floor(days / 365)}y ago`;
}

/** "Posted 5h ago", from the board's own time of a posting, or '' for a job with none. */
export function postedLabel(iso: string | null | undefined, now: number): string {
  const posted = Date.parse(iso ?? '');
  return Number.isNaN(posted) ? '' : `Posted ${agoOf(posted, now)}`;
}
