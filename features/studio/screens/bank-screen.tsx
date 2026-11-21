import { AgentFooter } from '@features/studio/components/agent-footer';
import { EmptyState, PrivateMark } from '@features/studio/components/parts';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { projectsOf, useStudio } from '@features/studio/components/studio-source';
import { studioPaths } from '@features/studio/gate';
import { Button } from '@repo/design-system/ui/button';
import { Icon } from '@repo/design-system/ui/icon';
import { List, ListLink, ListSection } from '@repo/design-system/ui/list';
import { Text } from '@repo/design-system/ui/text';
import { View } from 'react-native';

/** The facts that the Home chat added, at the top of the bank. */
function AddedFacts() {
  const { added } = useStudio();
  if (added.length === 0) {
    return null;
  }
  return (
    <View>
      <ListSection>
        <Text role="heading" aria-level={2} variant="caption" className="font-medium">
          Added from the Home chat
        </Text>
      </ListSection>
      <List variant="flush" aria-label="Facts added from the Home chat">
        {added.map((fact, index) => (
          // The list only grows at the front, so text and place name a row.
          <View
            key={`${added.length - index}-${fact.text}`}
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
  );
}

/**
 * The knowledge bank: each role, and its projects under it. A project opens
 * its four parts and its facts. The role stays in view while its projects
 * scroll under it. "Add a project" starts the task in the Home chat, so it
 * shows only while the chat is connected.
 */
export function BankScreen() {
  const studio = useStudio();
  const { chat, roles } = studio;
  const { Link, PlaceScreen, navigate } = useStudioRouter();
  const empty = roles.length === 0 && studio.added.length === 0;
  return (
    <PlaceScreen
      title="Knowledge bank"
      scrollKey="bank"
      action={
        chat ? (
          <Button
            size="compact"
            onPress={() => {
              chat.start('Add a project');
              navigate(studioPaths.home);
            }}
          >
            <Icon name="plus" className="text-fg-muted" />
            <Text variant="caption" className="font-medium">
              Add a project
            </Text>
          </Button>
        ) : undefined
      }
      footer={<AgentFooter placeholder="Tell the studio about your work…" />}
      contentClassName="pb-4"
    >
      {empty ? (
        <EmptyState
          title="Your knowledge bank is empty"
          body="Your roles, projects and facts show here. You add them by telling the Home chat about your work, once the chat is connected."
        />
      ) : (
        <Text variant="caption" tone="muted" className="px-4 py-3 tabular-nums desktop:px-5">
          {roles.length} roles, {projectsOf(studio).length} projects and {studio.factTotal} facts
        </Text>
      )}
      <AddedFacts />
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
              <Link key={project.id} href={studioPaths.project(project.id)}>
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
