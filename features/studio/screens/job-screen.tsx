import { AgentFooter } from '@features/studio/components/agent-footer';
import { EmptyState, SectionTitle, detailColumn } from '@features/studio/components/parts';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { useStudio } from '@features/studio/components/studio-source';
import type { FitRating, Job } from '@features/studio/components/studio-source';
import { studioPaths } from '@features/studio/gate';
import { Button } from '@repo/design-system/ui/button';
import { cn, focusRing } from '@repo/design-system/ui/cn';
import { Text } from '@repo/design-system/ui/text';
import { Platform, View } from 'react-native';

const back = { label: 'Jobs', href: studioPaths.jobs };

/** The score, the recommendation and the summary, then the one primary action. */
function FitSummary({ job, fit }: { readonly job: Job; readonly fit: FitRating }) {
  const { Link } = useStudioRouter();
  const score = job.score ?? 0;
  return (
    <View className="gap-5 rounded-surface border border-line bg-surface-raised p-4">
      <View className="flex-row items-start gap-4">
        <View
          aria-label={`Score ${score} of 10`}
          className="h-12 w-14 shrink-0 flex-row items-baseline justify-center rounded-control border border-line bg-surface pt-2"
        >
          <Text variant="title" className="tabular-nums">
            {score}
          </Text>
          <Text variant="caption" tone="subtle" className="tabular-nums">
            /10
          </Text>
        </View>
        <View className="min-w-0 flex-1 gap-1">
          <Text variant="label">{job.recommendation}</Text>
          <Text variant="caption" tone="muted" className="text-pretty">
            {fit.summary}
          </Text>
        </View>
      </View>
      <Link href={studioPaths.resume(job.id)}>
        <Button variant="primary" size="small" className="self-start">
          Write a resume
        </Button>
      </Link>
    </View>
  );
}

/** The strengths, each with the fact behind it and a link to its project. */
function Strengths({ fit }: { readonly fit: FitRating }) {
  const { Link } = useStudioRouter();
  return (
    <View className="gap-3">
      <SectionTitle>Strengths</SectionTitle>
      <View role="list" className="gap-4">
        {fit.strengths.map((strength) => (
          <View key={strength.text} role="listitem" className="gap-2">
            <Text variant="label" className="font-normal">
              {strength.text}
            </Text>
            <View className="gap-1 border-l-2 border-line pl-3">
              <Text variant="caption" tone="muted" className="text-pretty">
                {strength.fact}
              </Text>
              <Link href={studioPaths.project(strength.project.id)}>
                <Text
                  role="link"
                  variant="caption"
                  tone="subtle"
                  numberOfLines={1}
                  className={cn(
                    'self-start rounded-control underline decoration-line-strong underline-offset-2',
                    Platform.select({ web: 'hover:text-fg' }),
                    focusRing,
                  )}
                >
                  {strength.project.title}
                </Text>
              </Link>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}

/**
 * One job: its fit rating, the strengths with the fact behind each, and the
 * gaps. "Write a resume" is the one primary action.
 */
export function JobScreen({ id }: { readonly id: string }) {
  const studio = useStudio();
  const { Link, PlaceScreen } = useStudioRouter();
  const job = studio.jobs.find((item) => item.id === id);
  if (!job) {
    return (
      <PlaceScreen
        title="Job not found"
        back={back}
        scrollKey="job-missing"
        footer={<AgentFooter placeholder="Ask about your jobs…" />}
      >
        <EmptyState
          title="This job is not in your list"
          body="The link may be old, or the job closed and the studio removed it. Your other jobs are in Jobs."
          action={
            <Link href={studioPaths.jobs} replace>
              <Button size="compact">Open Jobs</Button>
            </Link>
          }
        />
      </PlaceScreen>
    );
  }
  const fit = studio.fitOf(job);
  return (
    <PlaceScreen
      title={job.title}
      back={back}
      scrollKey={`job-${job.id}`}
      contentClassName={detailColumn}
      footer={<AgentFooter placeholder="Ask about this job…" />}
    >
      <View className="gap-2">
        <Text variant="title" className="font-medium text-balance">
          {job.title}
        </Text>
        <Text variant="caption" tone="muted">
          {job.company} · {job.place}
          {job.stage === 'Found' ? '' : ` · ${job.stage}`}
        </Text>
      </View>
      {fit ? (
        <>
          <FitSummary job={job} fit={fit} />
          <Strengths fit={fit} />
          <View className="gap-3">
            <SectionTitle>Gaps</SectionTitle>
            <View role="list" className="gap-3">
              {fit.gaps.map((gap) => (
                <Text key={gap} role="listitem" variant="label" className="font-normal text-pretty">
                  {gap}
                </Text>
              ))}
            </View>
          </View>
        </>
      ) : (
        <EmptyState
          title="The studio has not rated this job yet"
          body="It rates a job once it has read the posting. The score, the strengths and the gaps show here then."
        />
      )}
    </PlaceScreen>
  );
}
