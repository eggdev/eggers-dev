import { Button } from '@repo/design-system/ui/button';
import { List, ListItem } from '@repo/design-system/ui/list';
import { Text } from '@repo/design-system/ui/text';
import { Link, useParams } from 'one';
import { View } from 'react-native';

import { projectById } from '@/lib/proposals/app-shell-data';
import { AgentFooter } from '@/lib/proposals/studio-shell/agent-footer';
import { detailColumn } from '@/lib/proposals/studio-shell/job';
import { EmptyState, PrivateMark, SectionTitle } from '@/lib/proposals/studio-shell/parts';
import { PlaceScreen } from '@/lib/proposals/studio-shell/place-screen';
import { paths } from '@/lib/proposals/studio-shell/studio';

const back = { label: 'Knowledge bank', href: paths.bank };

const parts = [
  ['Context', 'context'],
  ['Action', 'action'],
  ['Result', 'result'],
  ['Learning', 'learning'],
] as const;

/** One project: its four parts in order, then its facts, some marked "Private". */
export function ProjectScreen() {
  const { id } = useParams<{ id: string }>();
  const entry = projectById(id ?? '');
  if (!entry) {
    return (
      <PlaceScreen
        title="Project not found"
        back={back}
        scrollKey="project-missing"
        footer={<AgentFooter placeholder="Tell the studio about your work…" />}
      >
        <EmptyState
          title="This project is not in your bank"
          body="The link may be old, or the project was removed. Your projects are in the knowledge bank, under their roles."
          action={
            <Link href={paths.bank} replace asChild>
              <Button size="compact">Open the knowledge bank</Button>
            </Link>
          }
        />
      </PlaceScreen>
    );
  }
  const { project, role } = entry;
  const hidden = new Set(project.privateFacts);
  return (
    <PlaceScreen
      title={project.title}
      back={back}
      scrollKey={`project-${project.id}`}
      contentClassName={detailColumn}
      footer={<AgentFooter placeholder="Add a fact to this project…" />}
    >
      <View className="gap-2">
        <Text variant="title" className="font-medium text-balance">
          {project.title}
        </Text>
        <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
          <Text variant="caption" tone="muted" className="min-w-0 shrink text-pretty">
            {role.employer}
            {role.dates ? ` · ${role.dates}` : ''}
          </Text>
          {project.private ? <PrivateMark /> : null}
        </View>
      </View>
      <View className="gap-6">
        {parts.map(([label, key]) => (
          <View key={key} className="gap-1.5">
            <SectionTitle>{label}</SectionTitle>
            <Text variant="label" className="font-normal text-pretty">
              {project.carl[key]}
            </Text>
          </View>
        ))}
      </View>
      <View className="gap-3">
        <View className="flex-row items-baseline justify-between">
          <SectionTitle>Facts</SectionTitle>
          <Text variant="caption" tone="subtle" className="tabular-nums">
            {project.facts.length} facts, {hidden.size} private
          </Text>
        </View>
        <List aria-label={`Facts of ${project.title}`}>
          {project.facts.map((fact, index) => (
            <ListItem key={fact} className="min-h-11 items-start gap-4 py-2.5">
              <Text variant="caption" className="min-w-0 flex-1 text-pretty">
                {fact}
              </Text>
              {hidden.has(index) ? <PrivateMark /> : null}
            </ListItem>
          ))}
        </List>
      </View>
    </PlaceScreen>
  );
}
