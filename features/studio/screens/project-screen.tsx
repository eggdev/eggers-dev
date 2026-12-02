import { AgentFooter } from '@features/studio/components/agent-footer';
import { FieldEdit, SavedField, SaveStatus, useSaving } from '@features/studio/components/autosave';
import { FormSection, PrivateSwitch, factsLabel } from '@features/studio/components/bank-parts';
import {
  isBlankProject,
  isUntouched,
  markDiscarded,
  markTouched,
  wasDiscarded,
} from '@features/studio/components/blank-records';
import { FactList } from '@features/studio/components/fact-list';
import { EmptyState, detailColumn } from '@features/studio/components/parts';
import { useStudioRouter } from '@features/studio/components/studio-router';
import { TechnologySection } from '@features/studio/components/technology-parts';
import { studioPaths } from '@features/studio/gate';
import { bankLimits, deleteProject, editProject } from '@repo/bank/contract/bank';
import type { Project } from '@repo/bank/contract/bank';
import { projectsIn } from '@repo/bank/contract/tree';
import { useBank, useTechnologies } from '@repo/bank/ui/use-bank';
import { Button } from '@repo/design-system/ui/button';
import { FieldLabel } from '@repo/design-system/ui/field-label';
import { InlineConfirm } from '@repo/design-system/ui/inline-confirm';
import { Select } from '@repo/design-system/ui/select';
import { Switch } from '@repo/design-system/ui/switch';
import { Tabs } from '@repo/design-system/ui/tabs';
import { Text } from '@repo/design-system/ui/text';
import { mayFocusField } from '@repo/design-system/ui/text-field';
import { useCommand } from '@repo/sync/ui/sync-provider';
import { useId, useState } from 'react';
import { View } from 'react-native';

/** The four parts of a project, called CARL, with what each one is for. */
const parts = [
  ['context', 'Context', 'The situation, and why the work mattered.'],
  ['action', 'Action', 'What you did yourself.'],
  ['result', 'Result', 'What changed. A number helps.'],
  ['learning', 'Learning', 'What you took from the work. It is the insight you share.'],
] as const;

/** The tab that a project opens on: Facts at first, then the last one the owner chose in this visit. */
let lastTab = 'facts';

type ProjectEdit = Partial<
  Pick<Project, 'roleId' | 'name' | 'context' | 'action' | 'result' | 'learning' | 'active'>
>;

/**
 * One project: its name, its role, its switches "Actively working on" and
 * "Private", then its parts in three tabs: the story in four parts, the facts
 * as a list that the owner edits in place, and the technologies. A delete
 * under them names what goes with it. Each field saves on its own, as in the
 * profile form. A project that this visit added, and that the owner leaves
 * untouched and blank, is deleted as the owner leaves.
 */
export function ProjectScreen({ id }: { readonly id: string }) {
  const tree = useBank();
  const technologies = useTechnologies();
  const { Link, PlaceScreen, navigate, OnLeave } = useStudioRouter();
  const saving = useSaving();
  const edit = useCommand(editProject);
  const remove = useCommand(deleteProject);
  const roleField = useId();
  const [tab, setTab] = useState(lastTab);
  const node = projectsIn(tree).find((item) => item.project.id === id);
  const own = technologies.filter((item) => item.projectId === id);
  const leave = () => {
    if (node && isUntouched(id) && isBlankProject(node.project, node.facts.length, own.length)) {
      markDiscarded(id);
      remove({ id });
    }
  };
  if (!node) {
    const discarded = wasDiscarded(id);
    return (
      <PlaceScreen
        title={discarded ? 'Project removed' : 'Project not found'}
        back={{ label: 'Knowledge bank', href: studioPaths.bank }}
        scrollKey="project-missing"
        footer={<AgentFooter placeholder="Tell the studio about your work…" />}
      >
        <EmptyState
          title={
            discarded
              ? 'This project was empty, so it was removed'
              : 'This project is not in your bank'
          }
          body={
            discarded
              ? 'You left it before typing anything. Add a project from its role when you are ready.'
              : 'The link may be old, or the project was deleted. Your projects are in the knowledge bank, under their roles.'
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
  const { project, facts, role } = node;
  const touch = () => markTouched(project.id);
  const track = (transactionId: string) => {
    touch();
    saving.track(transactionId);
  };
  const save = (change: ProjectEdit) => track(edit({ id: project.id, ...change }));
  const roleName = role?.employer.trim() || 'Untitled role';
  const back = role
    ? { label: roleName, href: studioPaths.role(role.id) }
    : { label: 'Knowledge bank', href: studioPaths.bank };
  const roleOptions = [
    ...tree.roles.map((item) => ({
      value: item.role.id,
      label: item.role.employer.trim() || 'Untitled role',
    })),
    { value: '', label: 'No employer' },
  ];
  let hiddenByParent: string | undefined;
  if (role?.private) {
    hiddenByParent = `Its role, ${roleName}, is private, so this project and its facts stay off your public page.`;
  } else if (project.private) {
    hiddenByParent = 'This project is private, so none of its facts reach your public page.';
  }
  return (
    <FieldEdit value={touch}>
      <OnLeave run={leave} />
      <PlaceScreen
        title={project.name.trim() || 'Untitled project'}
        back={back}
        scrollKey={`project-${project.id}`}
        contentClassName={detailColumn}
        footer={<AgentFooter placeholder="Add a fact to this project…" />}
      >
        <View className="gap-1">
          <Text variant="caption" tone="muted" className="text-pretty">
            A named piece of work in four parts, with the facts that back it.
          </Text>
          <SaveStatus pending={saving.pending} refused={saving.refused} edited={saving.edited} />
        </View>
        <FormSection title="Project">
          <SavedField
            label="Name"
            hint="A short name that you would say aloud."
            value={project.name}
            save={(name) => save({ name })}
            maxLength={bankLimits.name}
            autoComplete="off"
            autoFocus={mayFocusField(project.name === '' && facts.length === 0)}
          />
          <View className="gap-1.5">
            <FieldLabel htmlFor={roleField}>Role</FieldLabel>
            <Select
              id={roleField}
              value={project.roleId}
              options={roleOptions}
              onChange={(roleId) => save({ roleId })}
            />
          </View>
          <Switch
            label="Actively working on"
            hint="Puts this project first among your latest work, such as a personal project you work on now."
            checked={project.active ?? false}
            onCheckedChange={(active) => save({ active })}
          />
          <PrivateSwitch
            record="project"
            id={project.id}
            stored={project.private}
            hint={
              role?.private
                ? `Its role is private, so this project is off your public page either way.`
                : 'Keeps this project and its facts off your public page. The studio still uses them.'
            }
            track={track}
          />
        </FormSection>
        <Tabs
          label="Parts of the project"
          value={tab}
          onValueChange={(next) => {
            lastTab = next;
            setTab(next);
          }}
          tabs={[
            {
              value: 'story',
              label: 'Story',
              panel: (
                <View className="gap-5">
                  {parts.map(([key, label, hint]) => (
                    <SavedField
                      key={key}
                      label={label}
                      hint={hint}
                      value={project[key]}
                      save={(text) => save({ [key]: text })}
                      maxLength={bankLimits.part}
                      autoComplete="off"
                      multiline
                    />
                  ))}
                </View>
              ),
            },
            {
              value: 'facts',
              label: 'Facts',
              panel: (
                <FactList
                  projectId={project.id}
                  facts={facts}
                  hiddenByParent={hiddenByParent}
                  track={track}
                />
              ),
            },
            {
              value: 'technologies',
              label: 'Technologies',
              panel: <TechnologySection projectId={project.id} technologies={own} track={track} />,
            },
          ]}
        />
        <View className="mt-6 gap-3 border-t border-line pt-6">
          <InlineConfirm
            label="Delete project"
            question={
              facts.length === 0
                ? 'Delete this project?'
                : `Delete this project and its ${factsLabel(facts.length)}?`
            }
            className="self-start"
            onConfirm={() => {
              track(remove({ id: project.id }));
              navigate(role ? studioPaths.role(role.id) : studioPaths.bank);
            }}
          />
        </View>
      </PlaceScreen>
    </FieldEdit>
  );
}
