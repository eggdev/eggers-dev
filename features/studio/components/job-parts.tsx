import {
  ageLabel,
  closesAhead,
  isFresh,
  isStrongFresh,
  shownFit,
  stopped,
} from '@features/studio/components/jobs-list';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { studioPaths } from '@features/studio/gate';
import { Button } from '@repo/design-system/ui/button';
import { ListLink } from '@repo/design-system/ui/list';
import { Select } from '@repo/design-system/ui/select';
import { Text } from '@repo/design-system/ui/text';
import { applied, followUpDue } from '@repo/jobs/contract/application-summary';
import { stages } from '@repo/jobs/contract/applications';
import type { Stage } from '@repo/jobs/contract/applications';
import type { Pull } from '@repo/jobs/contract/board-openings';
import { problemSentences } from '@repo/jobs/contract/boards';
import { ghostSignalOf } from '@repo/jobs/contract/job-signals';
import { setStage } from '@repo/jobs/contract/jobs';
import type { Fit, Job, WatchedCompany } from '@repo/jobs/contract/jobs';
import { hasJobAlerts } from '@repo/jobs/contract/prompt-guard';
import { sourceLabels } from '@repo/jobs/contract/sources';
import { useCommand } from '@repo/sync/ui/sync-provider';
import { memo } from 'react';
import { View } from 'react-native';

/** The stages as the choices of a select. */
const stageOptions = stages.map((stage) => ({ value: stage, label: stage }));

const isStage = (value: string): value is Stage => stages.some((stage) => stage === value);

export function BrowseCompanies() {
  const { Link } = useStudioRouter();
  return (
    <Link href={studioPaths.companies}>
      <Button size="small">Browse companies</Button>
    </Link>
  );
}

/**
 * The stage of a job as a select. A choice saves at once, as every studio
 * control does. `compact` fits a dense list row.
 */
export function StageSelect({
  job,
  id,
  compact = false,
  track,
}: {
  readonly job: Job;
  readonly id?: string;
  readonly compact?: boolean;
  readonly track?: (transactionId: string) => void;
}) {
  const run = useCommand(setStage);
  const name = job.title.trim() || 'this job';
  return (
    <Select
      id={id}
      size={compact ? 'compact' : 'default'}
      aria-label={id ? undefined : `Stage of ${name}`}
      value={job.stage}
      options={stageOptions}
      onChange={(stage) => {
        if (isStage(stage)) {
          const transactionId = run({ id: job.id, stage });
          track?.(transactionId);
        }
      }}
    />
  );
}

const dayFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const timeFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

/** A stored time as a day, such as "21 Nov 2026", or '' for none. */
export function dayLabel(iso: string): string {
  return iso ? dayFormat.format(new Date(iso)) : '';
}

/** A stored time as a day and a time, such as "21 Nov, 14:05", or '' for none. */
export function timeLabel(iso: string): string {
  return iso ? timeFormat.format(new Date(iso)) : '';
}

/** "1 job board" or "3 job boards". */
export function boardsLabel(count: number): string {
  return count === 1 ? '1 job board' : `${count} job boards`;
}

/** Whether a pull runs now and has not read this company's board yet. */
export function waitsForPull(company: WatchedCompany, pull: Pull | undefined): boolean {
  return pull?.running === true && company.lastReadAt < pull.startedAt;
}

/**
 * What the last read of a watched company says: when, how many postings,
 * how many suit the preferences, or why it failed. A failed read is in the
 * danger tone, so it never passes as a quiet line.
 */
export function readStatus(
  company: WatchedCompany,
  pull: Pull | undefined,
): { readonly text: string; readonly failed: boolean } {
  if (waitsForPull(company, pull)) {
    return { text: 'Reading the job board…', failed: false };
  }
  if (company.lastReadAt === '') {
    return { text: 'Not read yet. The studio reads a new board in a moment.', failed: false };
  }
  const when = timeLabel(company.lastReadAt);
  if (company.lastProblem !== '') {
    return { text: `${problemSentences[company.lastProblem]} Tried ${when}.`, failed: true };
  }
  const postings =
    company.lastPostingCount === 1 ? '1 posting' : `${company.lastPostingCount} postings`;
  return {
    text: `Read ${when}. ${postings}, ${company.lastKeptCount} suit your preferences.`,
    failed: false,
  };
}

/** A short line of what a job is: its company and its place, as the row and the job show them. */
export function jobLine(job: Job): string {
  return [job.company.trim(), job.place.trim()].filter(Boolean).join(' · ');
}

/** The short label of a job that a source past the watched companies found, or ''. */
function sourceLabelOf(job: Job): string {
  return job.foundBy ? sourceLabels[job.foundBy] : '';
}

/**
 * The score and the recommendation of a fit rating, such as "7/10 · Apply",
 * "Skip · hard stop" for a job a hard stop ruled out, or '' when the job has
 * no result to show. A rating that runs again keeps its last result; a
 * failed one shows none.
 */
function fitLabel(fit: Fit | undefined): string {
  if (!shownFit(fit)) {
    return '';
  }
  if (stopped(fit)) {
    return 'Skip · hard stop';
  }
  const base = `${fit.score}/10 · ${fit.recommendation}`;
  return fit.depth === 'quick' ? `Quick · ${base}` : base;
}

/** What a screen reader hears for the fit of a row. */
function fitWords(fit: Fit): string {
  if (stopped(fit)) {
    return 'Fit: skip, a hard stop rules this job out';
  }
  const prefix = fit.depth === 'quick' ? 'Quick fit' : 'Fit';
  return `${prefix} ${fit.score} of 10, ${fit.recommendation}`;
}

/** The quiet marks at the end of a row: a deadline ahead, a ghost signal, a posting gone, a read that failed. */
function marksOf(job: Job, now: number): ReadonlyArray<string> {
  const ghost = ghostSignalOf(job, now);
  return [
    ...(closesAhead(job, now) && !applied(job) ? [`Closes ${dayLabel(job.closesAt ?? '')}`] : []),
    ...(ghost ? [ghost.label] : []),
    ...(job.listed ? [] : ['No longer listed']),
    ...(job.readState === 'failed' ? ['Could not read the posting'] : []),
  ];
}

/**
 * The mark of a strong, fresh match: a fit of 8 or Apply on a posting less
 * than 72 hours old. Recruiters review in the order applications arrive, so
 * these are the jobs to apply for first.
 */
export function StrongFreshMark() {
  return (
    <View className="shrink-0 flex-row items-center rounded-pill border border-line-strong bg-selected px-2">
      <Text variant="caption" className="font-medium">
        Strong & fresh
      </Text>
    </View>
  );
}

/**
 * One job in the list: the title over its company and place, the score and
 * the recommendation of its fit rating when it has one, how long ago its
 * posting went up (or when the studio saw it), and its stage as a select at
 * the end of the row, beside the link. A fresh posting, a follow-up that is
 * due, a deadline ahead, a job that left its board, and a job the server
 * still reads, say so. A strong, fresh match says "Strong & fresh", and a
 * job a hard stop ruled out says "Skip · hard stop".
 */
export const JobListRow = memo(
  ({ job, fit, now }: { readonly job: Job; readonly fit?: Fit; readonly now: number }) => {
    const { Link } = useStudioRouter();
    const title = job.title.trim();
    const reading = job.readState === 'reading';
    const rating = fitLabel(fit);
    const due = followUpDue(job, now);
    // A fresh posting matters until the owner applies; a strong, fresh match says so instead.
    const strong = isStrongFresh(job, fit, now);
    const fresh = !strong && isFresh(job, now) && (job.stage === 'Found' || job.stage === 'Saved');
    const when = ageLabel(job, now);
    const label = sourceLabelOf(job);
    const marks = marksOf(job, now);
    const flagged = hasJobAlerts(job, fit);
    return (
      <Link href={studioPaths.job(job.id)}>
        <ListLink
          className="items-start desktop:items-center"
          trailing={<StageSelect job={job} compact />}
        >
          <View className="min-w-0 flex-1 gap-0.5 desktop:flex-row desktop:items-center desktop:gap-6">
            <Text
              variant="caption"
              tone={title ? 'default' : 'muted'}
              numberOfLines={2}
              className="font-medium desktop:flex-1"
            >
              {title || (reading ? 'Reading the posting…' : 'Untitled job')}
            </Text>
            <View className="flex-row flex-wrap items-center gap-x-2 gap-y-0.5 desktop:w-96 desktop:flex-nowrap desktop:justify-end">
              {flagged ? (
                <Text variant="caption" tone="danger" className="shrink-0 font-medium">
                  Prompt alert
                </Text>
              ) : null}
              {due ? (
                <Text variant="caption" tone="danger" className="shrink-0 font-medium">
                  Follow-up due
                </Text>
              ) : null}
              {strong ? <StrongFreshMark /> : null}
              {fresh ? (
                <Text variant="caption" className="shrink-0 font-medium">
                  Fresh
                </Text>
              ) : null}
              {rating && fit ? (
                <Text
                  variant="caption"
                  tone={stopped(fit) ? 'muted' : 'default'}
                  aria-label={fitWords(fit)}
                  className="shrink-0 font-medium tabular-nums"
                >
                  {rating}
                </Text>
              ) : null}
              {label ? (
                <Text
                  variant="caption"
                  tone="muted"
                  aria-label={`Found by ${label}`}
                  className="shrink-0 rounded-pill border border-line px-2"
                >
                  {label}
                </Text>
              ) : null}
              <Text variant="caption" tone="muted" numberOfLines={1} className="min-w-0 shrink">
                {jobLine(job) || job.url}
              </Text>
              {when ? (
                <Text variant="caption" tone="subtle" className="shrink-0 desktop:hidden">
                  {when}
                </Text>
              ) : null}
              {marks.length > 0 ? (
                <Text variant="caption" tone="subtle" className="shrink-0">
                  {marks.join(', ')}
                </Text>
              ) : null}
            </View>
          </View>
          <Text
            variant="caption"
            tone="subtle"
            className="hidden w-32 shrink-0 justify-end text-right tabular-nums desktop:flex"
          >
            {when}
          </Text>
        </ListLink>
      </Link>
    );
  },
);
JobListRow.displayName = 'JobListRow';
