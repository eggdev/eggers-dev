import { AgentFooter } from '@features/studio/components/agent-footer';
import { FieldEdit, SaveStatus, useSaving } from '@features/studio/components/autosave';
import {
  FormSection,
  PrivateSwitch,
  factsLabel,
  projectsLabel,
} from '@features/studio/components/bank-parts';
import {
  isBlankRole,
  isUntouched,
  markAdded,
  markDiscarded,
  markTouched,
  wasDiscarded,
} from '@features/studio/components/blank-records';
import { CoachList } from '@features/studio/components/coach-parts';
import { ImportReport } from '@features/studio/components/import-report';
import {
  EmptyState,
  PrivateMark,
  detailColumn,
  useOnePress,
} from '@features/studio/components/parts';
import { RoleFields } from '@features/studio/components/role-fields';
import type { RoleEdit } from '@features/studio/components/role-fields';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { TechnologySummary } from '@features/studio/components/technology-chips';
import { studioPaths } from '@features/studio/gate';
import { addProject, deleteRole, editRole } from '@repo/bank/contract/bank';
import { roleChecks } from '@repo/bank/contract/coach';
import { isSideRole } from '@repo/bank/contract/role-kind';
import { technologiesOf } from '@repo/bank/contract/technology-rollup';
import { useBank, useTechnologies } from '@repo/bank/ui/use-bank';
import { Button } from '@repo/design-system/ui/button';
import { Icon } from '@repo/design-system/ui/icon';
import { InlineConfirm } from '@repo/design-system/ui/inline-confirm';
import { List, ListLink } from '@repo/design-system/ui/list';
import { Text } from '@repo/design-system/ui/text';
import { mayFocusField } from '@repo/design-system/ui/text-field';
import { useCommand, useStampedCommand } from '@repo/sync/ui/sync-provider';
import { View } from 'react-native';

const back = { label: 'Knowledge bank', href: studioPaths.bank } as const;

/**
 * One role: its employer and the employer's website, its title and dates,
 * its "Private" mark, its projects, and a delete that names what goes with
 * it. The switch "Side project" makes it the owner's own project: the
 * employer reads as its name and the title as the owner's part, and the
 * fields that only an employer has go away. Each field saves on its own, as in the profile form. "Import" beside
 * "Add a project" adds the projects of a mined block to this role, and the
 * report of that import shows here. A new role opens with the employer
 * field ready. A role that this visit added, and that the
 * owner leaves untouched and blank, is deleted as the owner leaves.
 */
export function RoleScreen({ id }: { readonly id: string }) {
  const tree = useBank();
  const technologies = useTechnologies();
  const { Link, PlaceScreen, navigate, OnLeave } = useStudioRouter();
  const saving = useSaving();
  const edit = useCommand(editRole);
  const remove = useCommand(deleteRole);
  const addOne = useStampedCommand(addProject);
  const once = useOnePress();
  const node = tree.roles.find((item) => item.role.id === id);
  const leave = () => {
    if (node && isUntouched(id) && isBlankRole(node.role, node.projects.length)) {
      markDiscarded(id);
      remove({ id });
    }
  };
  if (!node) {
    const discarded = wasDiscarded(id);
    return (
      <PlaceScreen
        title={discarded ? 'Role removed' : 'Role not found'}
        back={back}
        scrollKey="role-missing"
        footer={<AgentFooter placeholder="Tell the studio about your work…" />}
      >
        <ImportReport place={id} className="mx-4 mt-4 desktop:mx-5" />
        <EmptyState
          title={
            discarded ? 'This role was empty, so it was removed' : 'This role is not in your bank'
          }
          body={
            discarded
              ? 'You left it before typing anything. Add a role from the knowledge bank when you are ready.'
              : 'The link may be old, or the role was deleted. Your roles are in the knowledge bank.'
          }
          action={
            <Link href={studioPaths.bank} replace>
              <Button size="compact">Open the knowledge bank</Button>
            </Link>
          }
        />
      </PlaceScreen>
    );
  }
  const { role, projects } = node;
  const touch = () => markTouched(role.id);
  const track = (transactionId: string) => {
    touch();
    saving.track(transactionId);
  };
  const save = (change: RoleEdit) => track(edit({ id: role.id, ...change }));
  const facts = projects.reduce((sum, project) => sum + project.facts.length, 0);
  const blank = role.employer === '' && role.title === '';
  const side = isSideRole(role);
  const noun = side ? 'side project' : 'role';
  const goes =
    projects.length === 0
      ? ''
      : `, its ${projectsLabel(projects.length)} and their ${factsLabel(facts)}`;
  return (
    <FieldEdit value={touch}>
      <OnLeave run={leave} />
      <PlaceScreen
        title={role.employer.trim() || (side ? 'New side project' : 'New role')}
        back={back}
        scrollKey={`role-${role.id}`}
        contentClassName={detailColumn}
        footer={<AgentFooter placeholder="Tell the studio about this role…" />}
      >
        <View className="gap-1">
          <Text variant="caption" tone="muted" className="text-pretty">
            {side
              ? 'Your own work, apart from any employer, such as an app you built. Your public chat answers from it unless you mark it private.'
              : 'A time of work at one employer. Your public chat answers from it unless you mark it private.'}
          </Text>
          <SaveStatus pending={saving.pending} refused={saving.refused} edited={saving.edited} />
        </View>
        <ImportReport place={role.id} />
        <FormSection title={side ? 'Side project' : 'Role'}>
          <RoleFields role={role} save={save} autoFocus={mayFocusField(blank)} />
          <PrivateSwitch
            record="role"
            id={role.id}
            stored={role.private}
            hint={`Keeps this ${noun}, its projects and their facts off your public page. The studio still uses them.`}
            track={track}
          />
        </FormSection>
        {side ? null : (
          <CoachList
            checks={roleChecks(
              role,
              tree.roles.map((item) => item.role),
            )}
            done="This role has a standard title, so a recruiter's parser can match it."
          />
        )}
        <FormSection
          title="Projects"
          action={
            <View className="flex-row items-center gap-2">
              <Link href={studioPaths.importToRole(role.id)}>
                <Button size="small">Import</Button>
              </Link>
              <Button
                size="small"
                onPress={() =>
                  once(() => {
                    const input = addOne({ roleId: role.id });
                    if (input) {
                      touch();
                      markAdded(input.id);
                      navigate(studioPaths.project(input.id));
                    }
                  })
                }
              >
                <Icon name="plus" className="text-fg-muted" />
                <Text variant="label" className="ml-1.5 font-medium">
                  Add a project
                </Text>
              </Button>
            </View>
          }
        >
          {projects.length === 0 ? (
            <Text variant="caption" tone="muted" className="text-pretty">
              No projects yet. A project is a named piece of work, told in four parts.
            </Text>
          ) : (
            <List
              aria-label={
                side
                  ? `Projects of ${role.employer.trim() || 'this side project'}`
                  : `Projects at ${role.employer.trim() || 'this role'}`
              }
            >
              {projects.map(({ project, facts: projectFacts }) => (
                <Link key={project.id} href={studioPaths.project(project.id)}>
                  <ListLink className="items-start desktop:px-4">
                    <Text
                      variant="caption"
                      tone={project.name.trim() ? 'default' : 'muted'}
                      numberOfLines={2}
                      className="min-w-0 flex-1 font-medium"
                    >
                      {project.name.trim() || 'Untitled project'}
                    </Text>
                    {project.private ? <PrivateMark /> : null}
                    <Text
                      variant="caption"
                      tone="subtle"
                      className="w-16 shrink-0 text-right tabular-nums"
                    >
                      {factsLabel(projectFacts.length)}
                    </Text>
                  </ListLink>
                </Link>
              ))}
            </List>
          )}
        </FormSection>
        <FormSection title="Technologies">
          <TechnologySummary
            uses={technologiesOf(
              projects.map((item) => item.project),
              [role],
              technologies,
            )}
          />
        </FormSection>
        <View className="mt-6 gap-3 border-t border-line pt-6">
          <InlineConfirm
            label={`Delete ${noun}`}
            question={`Delete this ${noun}${goes}?`}
            className="self-start"
            onConfirm={() => {
              track(remove({ id: role.id }));
              navigate(studioPaths.bank);
            }}
          />
        </View>
      </PlaceScreen>
    </FieldEdit>
  );
}
