import { AgentFooter } from '@features/studio/components/agent-footer';
import { dayLabel } from '@features/studio/components/job-parts';
import { EmptyState, SectionTitle, detailColumn } from '@features/studio/components/parts';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { studioPaths } from '@features/studio/gate';
import { Button } from '@repo/design-system/ui/button';
import { List, ListLink } from '@repo/design-system/ui/list';
import { Text } from '@repo/design-system/ui/text';
import {
  followUpDue,
  rateLabel,
  reviewAfter,
  summaryOf,
} from '@repo/jobs/contract/application-summary';
import type { Responses } from '@repo/jobs/contract/application-summary';
import { editApplication, howAppliedLabels, stages } from '@repo/jobs/contract/applications';
import type { Job } from '@repo/jobs/contract/jobs';
import { useJobs } from '@repo/jobs/ui/use-jobs';
import { useDisplayClock } from '@repo/sync/ui/clock';
import { useCommand } from '@repo/sync/ui/sync-provider';
import type { ReactNode } from 'react';
import { View } from 'react-native';

const back = { label: 'Jobs', href: studioPaths.jobs } as const;

/** "1 application" or "3 applications". */
const applicationsLabel = (count: number) =>
  count === 1 ? '1 application' : `${count} applications`;

/** One row of a small table: its name at the start, its value at the end. */
function Row({
  label,
  value,
  bar,
}: {
  readonly label: string;
  readonly value: string;
  /** The share of the row, from 0 to 1, drawn as a thin bar under it. */
  readonly bar?: number;
}) {
  return (
    <View
      role="listitem"
      className={bar === undefined ? 'gap-1.5 border-b border-line py-2.5' : 'gap-1.5 py-2'}
    >
      <View className="flex-row items-baseline justify-between gap-3">
        <Text variant="caption">{label}</Text>
        <Text variant="caption" className="font-medium tabular-nums">
          {value}
        </Text>
      </View>
      {bar === undefined ? null : (
        <View aria-hidden className="h-1 overflow-hidden rounded-pill bg-press">
          <View className="h-1 rounded-pill bg-fg-muted" style={{ width: `${bar * 100}%` }} />
        </View>
      )}
    </View>
  );
}

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }) {
  return (
    <View className="gap-3">
      <SectionTitle>{title}</SectionTitle>
      {children}
    </View>
  );
}

/** "3 of 12 · 25%": the applications that reached Interviewing, of all of them. */
const answersLabel = (responses: Responses) =>
  `${responses.responded} of ${responses.applied} · ${rateLabel(responses)}`;

/** The follow-ups that are due, each with a link to its job and "Mark done". */
function DueFollowUps({ due }: { readonly due: ReadonlyArray<Job> }) {
  const { Link } = useStudioRouter();
  const edit = useCommand(editApplication);
  if (due.length === 0) {
    return (
      <Text variant="caption" tone="muted">
        No follow-up is due. A job you move to Applied gets one a week later.
      </Text>
    );
  }
  return (
    <List variant="card" aria-label="Follow-ups due">
      {due.map((job) => (
        <Link key={job.id} href={studioPaths.job(job.id)}>
          <ListLink
            trailing={
              <Button
                size="compact"
                aria-label={`Mark the follow-up of ${job.title || 'this job'} done`}
                onPress={() => edit({ id: job.id, followUpAt: '' })}
              >
                Mark done
              </Button>
            }
          >
            <View className="min-w-0 flex-1 gap-0.5">
              <Text variant="caption" className="font-medium" numberOfLines={1}>
                {job.title || 'Untitled job'}
              </Text>
              <Text variant="caption" tone="muted" numberOfLines={1}>
                {[job.company, `due since ${dayLabel(job.followUpAt ?? '')}`]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
          </ListLink>
        </Link>
      ))}
    </List>
  );
}

/**
 * Applications: how the owner's job hunt is going, from the jobs on this
 * device. The follow-ups that are due come first. Then the jobs at each
 * stage, how many applications reached Interviewing, overall and by how the
 * owner applied, and the median days from a posting going up to the
 * application. Simple rows, no chart.
 */
export function ApplicationsScreen() {
  const jobs = useJobs();
  const now = useDisplayClock();
  const { Link, PlaceScreen } = useStudioRouter();
  const summary = summaryOf(jobs);
  const due = jobs.filter((job) => followUpDue(job, now));
  const sent = summary.total.applied;
  const most = Math.max(1, ...stages.map((stage) => summary.byStage[stage]));
  return (
    <PlaceScreen
      title="Applications"
      back={back}
      scrollKey="job-applications"
      contentClassName={detailColumn}
      footer={<AgentFooter placeholder="Ask about your applications…" />}
    >
      {jobs.length === 0 ? (
        <EmptyState
          title="No jobs yet"
          body="Once you move a job to Applied, its numbers show here."
          action={
            <Link href={studioPaths.jobs} replace>
              <Button size="small">Open Jobs</Button>
            </Link>
          }
        />
      ) : (
        <>
          <View className="gap-1">
            <Text variant="label" className="tabular-nums">
              {`${applicationsLabel(sent)} tracked`}
            </Text>
            <Text variant="caption" tone="muted" className="text-pretty">
              {sent >= reviewAfter
                ? 'Enough rows to read patterns from: compare the ways you applied below.'
                : `Track about ${reviewAfter}, then read the patterns. Set how you applied on each one, so the answers below can split by it.`}
            </Text>
          </View>
          <Section title="Follow-ups due">
            <DueFollowUps due={due} />
          </Section>
          <Section title="Jobs at each stage">
            <View role="list">
              {stages.map((stage) => (
                <Row
                  key={stage}
                  label={stage}
                  value={String(summary.byStage[stage])}
                  bar={summary.byStage[stage] / most}
                />
              ))}
            </View>
          </Section>
          <Section title="Answers">
            <Text variant="caption" tone="muted" className="-mt-1 text-pretty">
              The applications that reached Interviewing, of all you sent.
            </Text>
            <View role="list">
              <Row label="All applications" value={answersLabel(summary.total)} />
              {summary.byWay.map((row) => (
                <Row
                  key={row.way || 'unset'}
                  label={howAppliedLabels[row.way]}
                  value={answersLabel(row.responses)}
                />
              ))}
            </View>
          </Section>
          <Section title="Days to apply">
            <Text variant="caption" className="text-pretty">
              {summary.daysToApply === undefined
                ? 'No application has a posting time yet. Jobs from a watched board have one; jobs you type do not.'
                : `Median ${summary.daysToApply.toFixed(1)} days from a posting going up to your application, over ${applicationsLabel(summary.timed)}.`}
            </Text>
            <Text variant="caption" tone="muted" className="text-pretty">
              Applying within 24 to 72 hours of a posting puts you among the first applicants.
            </Text>
          </Section>
        </>
      )}
    </PlaceScreen>
  );
}
