import { isFresh } from '@features/studio/components/jobs-list';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { studioPaths } from '@features/studio/gate';
import { ListLink } from '@repo/design-system/ui/list';
import { Select } from '@repo/design-system/ui/select';
import { Text } from '@repo/design-system/ui/text';
import { followUpDue } from '@repo/jobs/contract/application-summary';
import { stages } from '@repo/jobs/contract/applications';
import type { Stage } from '@repo/jobs/contract/applications';
import { problemSentences } from '@repo/jobs/contract/boards';
import { setStage } from '@repo/jobs/contract/jobs';
import type { Fit, Job, Pull, WatchedCompany } from '@repo/jobs/contract/jobs';
import { useCommand } from '@repo/sync/ui/sync-provider';
import { View } from 'react-native';

/** The stages as the choices of a select. */
const stageOptions = stages.map((stage) => ({ value: stage, label: stage }));

const isStage = (value: string): value is Stage => stages.some((stage) => stage === value);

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

const minute = 60_000;
const hour = 60 * minute;

/**
 * How long ago a posting went up, such as "Posted 5h ago", from its board's
 * own time, or '' for a job with none. Past 30 days it names the day.
 */
export function postedLabel(iso: string | null | undefined, now: number): string {
  const posted = Date.parse(iso ?? '');
  if (Number.isNaN(posted)) {
    return '';
  }
  const age = Math.max(0, now - posted);
  if (age < hour) {
    return age < minute ? 'Posted just now' : `Posted ${Math.floor(age / minute)}m ago`;
  }
  if (age < 24 * hour) {
    return `Posted ${Math.floor(age / hour)}h ago`;
  }
  const days = Math.floor(age / (24 * hour));
  return days <= 30 ? `Posted ${days}d ago` : `Posted ${dayLabel(iso ?? '')}`;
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

/**
 * The score and the recommendation of a fit rating, such as "7/10 · Apply",
 * or '' when the job has no result to show. A rating that runs again keeps
 * its last result; a failed one shows none.
 */
function fitLabel(fit: Fit | undefined): string {
  if (!fit || fit.state === 'failed' || fit.score === 0) {
    return '';
  }
  return `${fit.score}/10 · ${fit.recommendation}`;
}

/**
 * One job in the list: the title over its company and place, the score and
 * the recommendation of its fit rating when it has one, how long ago its
 * posting went up (or the day it was found), and its stage as a select at
 * the end of the row, beside the link. A fresh posting, a follow-up that is
 * due, a job that left its board, and a job the server still reads, say so.
 */
export function JobListRow({
  job,
  fit,
  now,
}: {
  readonly job: Job;
  readonly fit?: Fit;
  readonly now: number;
}) {
  const { Link } = useStudioRouter();
  const title = job.title.trim();
  const reading = job.readState === 'reading';
  const rating = fitLabel(fit);
  const due = followUpDue(job, now);
  // A fresh posting matters until the owner applies.
  const fresh = isFresh(job, now) && (job.stage === 'Found' || job.stage === 'Saved');
  const posted = postedLabel(job.postedAt, now);
  const when = posted || `Found ${dayLabel(job.foundAt)}`;
  const marks = [
    ...(job.listed ? [] : ['No longer listed']),
    ...(job.readState === 'failed' ? ['Could not read the posting'] : []),
  ];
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
          <View className="flex-row items-center gap-2 desktop:w-96 desktop:justify-end">
            {due ? (
              <Text variant="caption" tone="danger" className="shrink-0 font-medium">
                Follow-up due
              </Text>
            ) : null}
            {fresh ? (
              <Text variant="caption" className="shrink-0 font-medium">
                Fresh
              </Text>
            ) : null}
            {rating ? (
              <Text
                variant="caption"
                aria-label={`Fit ${fit?.score} of 10, ${fit?.recommendation}`}
                className="shrink-0 font-medium tabular-nums"
              >
                {rating}
              </Text>
            ) : null}
            <Text variant="caption" tone="muted" numberOfLines={1} className="min-w-0 shrink">
              {jobLine(job) || job.url}
            </Text>
            {posted ? (
              <Text variant="caption" tone="subtle" className="shrink-0 desktop:hidden">
                {posted.replace('Posted ', '')}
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
}
