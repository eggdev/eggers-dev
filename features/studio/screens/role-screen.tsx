import { AgentFooter } from '@features/studio/components/agent-footer';
import { FieldEdit, SavedField, SaveStatus, useSaving } from '@features/studio/components/autosave';
import {
  FormSection,
  MonthField,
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
  externalLink,
  useOnePress,
} from '@features/studio/components/parts';
import { useStudioRouter, webAddressOf } from '@features/studio/components/studio-router';
import { TechnologySummary } from '@features/studio/components/technology-chips';
import { studioPaths } from '@features/studio/gate';
import { addProject, deleteRole, editRole } from '@repo/bank/contract/bank';
import type { Role } from '@repo/bank/contract/bank';
import { datesProblem, websiteLabel, websiteOf, websiteProblem } from '@repo/bank/contract/checks';
import { roleChecks } from '@repo/bank/contract/coach';
import { bankLimits } from '@repo/bank/contract/limits';
import { technologiesOf } from '@repo/bank/contract/technology-rollup';
import { useBank, useTechnologies } from '@repo/bank/ui/use-bank';
import { Button } from '@repo/design-system/ui/button';
import { cn } from '@repo/design-system/ui/cn';
import { Icon } from '@repo/design-system/ui/icon';
import { InlineConfirm } from '@repo/design-system/ui/inline-confirm';
import { List, ListLink } from '@repo/design-system/ui/list';
import { Switch } from '@repo/design-system/ui/switch';
import { Text } from '@repo/design-system/ui/text';
import { mayFocusField } from '@repo/design-system/ui/text-field';
import { useCommand, useStampedCommand } from '@repo/sync/ui/sync-provider';
import { use, useState } from 'react';
import { View } from 'react-native';

const back = { label: 'Knowledge bank', href: studioPaths.bank } as const;

/** The edit of one role: the fields that change. */
type RoleEdit = Partial<
  Pick<
    Role,
    'employer' | 'website' | 'title' | 'standardTitle' | 'location' | 'legalName' | 'start' | 'end'
  >
>;

/**
 * The dates of a role: the start, whether the owner works there now, and the
 * end. Turning "I work here now" off shows the end, and saves nothing until
 * the owner picks a month: until then the role still reads as held now.
 */
function Dates({ role, save }: { readonly role: Role; readonly save: (edit: RoleEdit) => void }) {
  const [leaving, setLeaving] = useState(false);
  const edited = use(FieldEdit);
  const current = role.end === '' && !leaving;
  return (
    <>
      <MonthField
        label="Start"
        value={role.start}
        save={(start) => save({ start })}
        problemOf={(start) => datesProblem({ start, end: role.end })}
      />
      <Switch
        label="I work here now"
        hint="On means the role has no end."
        checked={current}
        onCheckedChange={(now) => {
          edited?.();
          setLeaving(!now);
          if (now && role.end !== '') {
            save({ end: '' });
          }
        }}
      />
      {current ? null : (
        <MonthField
          label="End"
          hint={
            role.end === ''
              ? 'Choose the month you left. Until you do, the role reads as one you hold now.'
              : undefined
          }
          value={role.end}
          save={(end) => save({ end })}
          problemOf={(end) => datesProblem({ start: role.start, end })}
        />
      )}
    </>
  );
}

/**
 * The employer's website: a field that takes a bare domain or a whole link
 * and saves its origin, and a link to the saved site that opens a new tab.
 * While the owner types, the link keeps the site it had when the edit
 * began, and it follows the store once the field shows the store again. So
 * the link changes when the owner leaves the field, not mid-word, and the
 * fields under it do not move while the owner types.
 */
function Website({ role, save }: { readonly role: Role; readonly save: (edit: RoleEdit) => void }) {
  const { ExternalLink } = useStudioRouter();
  const stored = role.website ?? '';
  const [atEditStart, setAtEditStart] = useState<string | null>(null);
  const linked = atEditStart ?? stored;
  const href = webAddressOf(linked);
  return (
    <View className="gap-1">
      <SavedField
        label="Website"
        hint="The employer's site, such as nba.com."
        value={stored}
        save={(website) => save({ website })}
        onDraft={(text) => setAtEditStart((before) => (text === null ? null : (before ?? stored)))}
        problemOf={websiteProblem}
        storedOf={(text) => websiteOf(text) ?? text.trim()}
        maxLength={bankLimits.website}
        inputMode="url"
        autoComplete="url"
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
      />
      {href ? (
        <ExternalLink href={href} className={cn(externalLink, 'self-start')}>
          {websiteLabel(linked)}
          <Icon name="arrow-up-right" className="text-fg-muted" />
        </ExternalLink>
      ) : null}
    </View>
  );
}

/**
 * One role: its employer and the employer's website, its title and dates,
 * its "Private" mark, its projects, and a delete that names what goes with
 * it. Each field saves on its own, as in the profile form. "Import" beside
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
  const goes =
    projects.length === 0
      ? ''
      : `, its ${projectsLabel(projects.length)} and their ${factsLabel(facts)}`;
  return (
    <FieldEdit value={touch}>
      <OnLeave run={leave} />
      <PlaceScreen
        title={role.employer.trim() || 'New role'}
        back={back}
        scrollKey={`role-${role.id}`}
        contentClassName={detailColumn}
        footer={<AgentFooter placeholder="Tell the studio about this role…" />}
      >
        <View className="gap-1">
          <Text variant="caption" tone="muted" className="text-pretty">
            A time of work at one employer. Your public chat answers from it unless you mark it
            private.
          </Text>
          <SaveStatus pending={saving.pending} refused={saving.refused} edited={saving.edited} />
        </View>
        <ImportReport place={role.id} />
        <FormSection title="Role">
          <SavedField
            label="Employer"
            value={role.employer}
            save={(employer) => save({ employer })}
            maxLength={bankLimits.employer}
            autoComplete="organization"
            autoCapitalize="words"
            autoCorrect={false}
            spellCheck={false}
            autoFocus={mayFocusField(blank)}
          />
          <Website role={role} save={save} />
          <SavedField
            label="Legal name"
            hint="The employer's name on a resume, such as Acme, Inc. Leave it empty to use the employer."
            value={role.legalName ?? ''}
            save={(legalName) => save({ legalName })}
            maxLength={bankLimits.employer}
            autoComplete="off"
            autoCapitalize="words"
            autoCorrect={false}
            spellCheck={false}
          />
          <SavedField
            label="Title"
            hint="Your title there, such as Member of Technical Staff."
            value={role.title}
            save={(title) => save({ title })}
            maxLength={bankLimits.title}
            autoComplete="organization-title"
          />
          <SavedField
            label="Standard title"
            hint="The title other companies use for the same work, such as Senior Software Engineer. Recruiters' parsers match on it."
            value={role.standardTitle ?? ''}
            save={(standardTitle) => save({ standardTitle })}
            maxLength={bankLimits.title}
            autoComplete="off"
            autoCapitalize="words"
          />
          <SavedField
            label="Location"
            hint="Where you worked: a city and region, such as Berlin, Germany, or Remote."
            value={role.location ?? ''}
            save={(location) => save({ location })}
            maxLength={bankLimits.location}
            autoComplete="off"
            autoCapitalize="words"
          />
          <Dates role={role} save={save} />
          <PrivateSwitch
            record="role"
            id={role.id}
            stored={role.private}
            hint="Keeps this role, its projects and their facts off your public page. The studio still uses them."
            track={track}
          />
        </FormSection>
        <CoachList
          checks={roleChecks(role)}
          done="This role has a standard title, so a recruiter's parser can match it."
        />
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
            <List aria-label={`Projects at ${role.employer.trim() || 'this role'}`}>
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
            label="Delete role"
            question={`Delete this role${goes}?`}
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
