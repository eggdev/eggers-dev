import { AgentFooter } from '@features/studio/components/agent-footer';
import { EmptyState, JobRow } from '@features/studio/components/parts';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { useStudio } from '@features/studio/components/studio-source';
import type { Job } from '@features/studio/components/studio-source';
import { studioPaths } from '@features/studio/gate';
import { Button } from '@repo/design-system/ui/button';
import { Icon } from '@repo/design-system/ui/icon';
import { List } from '@repo/design-system/ui/list';
import { Nav, NavItem } from '@repo/design-system/ui/nav';
import { Text } from '@repo/design-system/ui/text';
import { View } from 'react-native';

const stages = [
  { id: 'all', label: 'All', keep: () => true },
  { id: 'new', label: 'New', keep: (job: Job) => job.isNew },
  { id: 'saved', label: 'Saved', keep: (job: Job) => job.stage === 'Saved' },
  { id: 'applied', label: 'Applied', keep: (job: Job) => job.stage === 'Applied' },
] as const;

type StageId = (typeof stages)[number]['id'];

/** What an empty view says, and why. */
const empty: Record<StageId, { title: string; body: string }> = {
  all: {
    title: 'No jobs yet',
    body: 'The studio pulls jobs from your watched companies each day, and the best fit shows first. You can also add a job by hand from the Home chat.',
  },
  new: {
    title: 'No new jobs since yesterday',
    body: 'The studio pulls jobs from your watched companies each day. New ones show here.',
  },
  saved: {
    title: 'You have not saved a job yet',
    body: 'Save a job from its page to keep it here.',
  },
  applied: {
    title: 'You have not applied to a job yet',
    body: 'When you apply for a job, set its stage to Applied, and it shows here.',
  },
};

/** What the list says while the daily pull of job boards is not set up. */
const notPulled = {
  title: 'No jobs yet',
  body: 'Jobs from the job boards of your watched companies show here, best fit first. The daily pull of job boards is not set up, so the list is empty.',
};

/**
 * Jobs: every job from the watched companies, best fit first. The stage
 * lives in the address, so a view can be linked to and the Back button
 * keeps it. "Add a job" starts the task in the Home chat, so it shows only
 * while the chat is connected.
 */
export function JobsScreen({ stage: stageId }: { readonly stage?: string }) {
  const studio = useStudio();
  const { chat } = studio;
  const { Link, PlaceScreen, navigate } = useStudioRouter();
  const stage = stages.find((item) => item.id === stageId) ?? stages[0];
  const shown = studio.jobs.filter(stage.keep);
  const emptyView = studio.jobs.length === 0 && !chat ? notPulled : empty[stage.id];
  return (
    <PlaceScreen
      title="Jobs"
      scrollKey={`jobs-${stage.id}`}
      action={
        chat ? (
          <Button
            size="compact"
            onPress={() => {
              chat.start('Add a job');
              navigate(studioPaths.home);
            }}
          >
            <Icon name="plus" className="text-fg-muted" />
            <Text variant="caption" className="font-medium">
              Add a job
            </Text>
          </Button>
        ) : undefined
      }
      bar={
        <View className="min-h-10 shrink-0 flex-row items-center border-b border-line px-2.5 py-1.5 desktop:px-3.5">
          <Nav variant="top" aria-label="Job stages">
            {stages.map((item) => (
              <Link key={item.id} href={studioPaths.jobsAt(item.id)} replace>
                <NavItem
                  label={item.label}
                  count={String(studio.jobs.filter(item.keep).length)}
                  selected={item.id === stage.id}
                />
              </Link>
            ))}
          </Nav>
        </View>
      }
      footer={<AgentFooter placeholder="Ask about these jobs…" />}
    >
      {shown.length === 0 ? (
        <EmptyState
          title={emptyView.title}
          body={emptyView.body}
          action={
            stage.id === 'all' ? undefined : (
              <Link href={studioPaths.jobs} replace>
                <Button size="compact">Show all jobs</Button>
              </Link>
            )
          }
        />
      ) : (
        <List variant="flush" aria-label={`${stage.label} jobs, best fit first`}>
          {shown.map((job) => (
            <JobRow key={job.id} job={job} />
          ))}
        </List>
      )}
    </PlaceScreen>
  );
}
