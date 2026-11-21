import { Button } from '@repo/design-system/ui/button';
import { Icon } from '@repo/design-system/ui/icon';
import { List } from '@repo/design-system/ui/list';
import { Nav, NavItem } from '@repo/design-system/ui/nav';
import { Text } from '@repo/design-system/ui/text';
import { Link, useParams, useRouter } from 'one';
import { View } from 'react-native';

import type { Job } from '@/lib/proposals/app-shell-data';
import { AgentFooter } from '@/lib/proposals/studio-shell/agent-footer';
import { EmptyState, JobRow } from '@/lib/proposals/studio-shell/parts';
import { PlaceScreen } from '@/lib/proposals/studio-shell/place-screen';
import { paths, useStudioShell } from '@/lib/proposals/studio-shell/studio';

const stages = [
  { id: 'all', label: 'All', keep: () => true },
  { id: 'new', label: 'New', keep: (job: Job) => job.isNew },
  { id: 'saved', label: 'Saved', keep: (job: Job) => job.stage === 'Saved' },
  { id: 'applied', label: 'Applied', keep: (job: Job) => job.stage === 'Applied' },
] as const;

/** What an empty view says, and why. */
const empty: Record<(typeof stages)[number]['id'], { title: string; body: string }> = {
  all: {
    title: 'No jobs yet',
    body: 'The studio pulls jobs from your watched companies each day. Add a job by hand from the Home chat.',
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

/**
 * Jobs: every job from the watched companies, best fit first. The stage
 * lives in the address, so a view can be linked to and the Back button
 * keeps it.
 */
export function JobsScreen() {
  const studio = useStudioShell();
  const router = useRouter();
  const params = useParams<{ stage?: string }>();
  const stage = stages.find((item) => item.id === params.stage) ?? stages[0];
  const shown = studio.jobs.filter(stage.keep);
  return (
    <PlaceScreen
      title="Jobs"
      scrollKey={`jobs-${stage.id}`}
      action={
        <Button
          size="compact"
          onPress={() => {
            studio.start('Add a job');
            router.navigate(paths.home);
          }}
        >
          <Icon name="plus" className="text-fg-muted" />
          <Text variant="caption" className="font-medium">
            Add a job
          </Text>
        </Button>
      }
      bar={
        <View className="min-h-10 shrink-0 flex-row items-center border-b border-line px-2.5 py-1.5 desktop:px-3.5">
          <Nav variant="top" aria-label="Job stages">
            {stages.map((item) => (
              <Link
                key={item.id}
                href={{
                  pathname: paths.jobs,
                  params: item.id === 'all' ? {} : { stage: item.id },
                }}
                replace
                asChild
              >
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
          title={empty[stage.id].title}
          body={empty[stage.id].body}
          action={
            <Link href={paths.jobs} replace asChild>
              <Button size="compact">Show all jobs</Button>
            </Link>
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
