import { Button } from '@repo/design-system/ui/button';
import { Icon } from '@repo/design-system/ui/icon';
import { List, ListLink, ListSection } from '@repo/design-system/ui/list';
import { Text } from '@repo/design-system/ui/text';
import { Link, useRouter } from 'one';
import { View } from 'react-native';

import { projects, roles } from '@/lib/proposals/app-shell-data';
import { AgentFooter } from '@/lib/proposals/studio-shell/agent-footer';
import { PrivateMark } from '@/lib/proposals/studio-shell/parts';
import { PlaceScreen } from '@/lib/proposals/studio-shell/place-screen';
import { paths, useStudioShell } from '@/lib/proposals/studio-shell/studio';

/**
 * The knowledge bank: each role, and its projects under it. A project opens
 * its four parts and its facts. The role stays in view while its projects
 * scroll under it.
 */
export function BankScreen() {
  const studio = useStudioShell();
  const router = useRouter();
  return (
    <PlaceScreen
      title="Knowledge bank"
      scrollKey="bank"
      action={
        <Button
          size="compact"
          onPress={() => {
            studio.start('Add a project');
            router.navigate(paths.home);
          }}
        >
          <Icon name="plus" className="text-fg-muted" />
          <Text variant="caption" className="font-medium">
            Add a project
          </Text>
        </Button>
      }
      footer={<AgentFooter placeholder="Tell the studio about your work…" />}
      contentClassName="pb-4"
    >
      <Text variant="caption" tone="muted" className="px-4 py-3 tabular-nums desktop:px-5">
        {roles.length} roles, {projects.length} projects and {studio.factTotal} facts
      </Text>
      {studio.added.length > 0 ? (
        <View>
          <ListSection>
            <Text role="heading" aria-level={2} variant="caption" className="font-medium">
              Added from the Home chat
            </Text>
          </ListSection>
          <List variant="flush" aria-label="Facts added from the Home chat">
            {studio.added.map((fact, index) => (
              // The list only grows at the front, so text and place name a row.
              <View
                key={`${studio.added.length - index}-${fact.text}`}
                role="listitem"
                className="gap-0.5 border-t border-line px-4 py-2.5 first:border-t-0 desktop:px-5"
              >
                <Text variant="caption" className="font-medium text-pretty">
                  {fact.text}
                </Text>
                <Text variant="caption" tone="subtle" numberOfLines={1}>
                  {fact.project}
                </Text>
              </View>
            ))}
          </List>
        </View>
      ) : null}
      {roles.map((role) => (
        <View key={role.employer}>
          <ListSection>
            <Text role="heading" aria-level={2} variant="caption" className="font-medium">
              {role.employer}
            </Text>
            <Text variant="caption" tone="muted" className="min-w-0 shrink text-pretty">
              {role.dates ? `${role.title}, ${role.dates}` : role.title}
            </Text>
          </ListSection>
          <List variant="flush" aria-label={`Projects at ${role.employer}`}>
            {role.projects.map((project) => (
              <Link key={project.id} href={paths.project(project.id)} asChild>
                <ListLink className="items-start">
                  <Text variant="caption" numberOfLines={2} className="min-w-0 flex-1 font-medium">
                    {project.title}
                  </Text>
                  {project.private ? <PrivateMark /> : null}
                  <Text
                    variant="caption"
                    tone="subtle"
                    className="w-14 shrink-0 text-right tabular-nums"
                  >
                    {project.facts.length} facts
                  </Text>
                </ListLink>
              </Link>
            ))}
          </List>
        </View>
      ))}
    </PlaceScreen>
  );
}
