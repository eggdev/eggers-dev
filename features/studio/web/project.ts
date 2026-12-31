import * as Studio from '@features/studio/gate';
import * as SharedModel from '@features/studio/model/bank-screen';
import * as ScreenModel from '@features/studio/model/project-screen';
import * as BankScreenWeb from '@features/studio/web/bank';
import * as Shared from '@features/studio/web/bank-parts';
import * as Parts from '@features/studio/web/project-parts';
import * as AgentStats from '@repo/bank/contract/agent-stats';
import type * as Bank from '@repo/bank/contract/bank';
import * as Coach from '@repo/bank/contract/coach';
import * as Limits from '@repo/bank/contract/limits';
import * as RoleKind from '@repo/bank/contract/role-kind';
import * as Suggestions from '@repo/bank/contract/suggestions';
import * as Tree from '@repo/bank/contract/tree';
import { emptyState } from '@repo/design-system/ui/web/empty-state';
import { label as uiLabel } from '@repo/design-system/ui/web/label';
import { nativeSelect } from '@repo/design-system/ui/web/native-select';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import { switchControl } from '@repo/design-system/ui/web/switch';
import { tabs } from '@repo/design-system/ui/web/tabs';
import { Array } from 'effect';
import { Component } from 'effect/ui';
import { Html } from 'effect/ui/html';

const { Message, Change } = ScreenModel;
type Msg = typeof Message.Type;
type Model = typeof ScreenModel.definition.model.Type;

const storyHints: globalThis.Record<Suggestions.CarlPart, string> = {
  context: 'The situation and why the work mattered.',
  action: 'What you did yourself. Use "I" for your part.',
  result: 'What changed and by how much. Include a number when you have one.',
  learning: 'What you learned and what you do differently now.',
};

const scopeFields: ReadonlyArray<{
  readonly field: 'teamSize' | 'partners' | 'reach';
  readonly label: string;
  readonly hint: string;
}> = [
  {
    field: 'teamSize',
    label: 'Team size',
    hint: 'Number of people involved, such as 6 engineers.',
  },
  {
    field: 'partners',
    label: 'Partner teams',
    hint: 'Teams you worked with, such as Payments and Risk.',
  },
  {
    field: 'reach',
    label: 'Users or scale',
    hint: 'Who or how much the work reached, such as 2 million monthly users.',
  },
];

function projectField(
  h: Html.H<Msg>,
  project: Bank.Project,
  field: typeof ScreenModel.projectField.Type,
  textLabel: string,
  max: number,
  hint?: string,
  multiline = false,
) {
  const id = `project-${field}`;
  const commit = (value: string) => Message.Changed({ change: Change.Edited({ field, value }) });
  return Shared.bankField(
    h,
    {
      id,
      label: textLabel,
      value: project[field] ?? '',
      track: project.id,
      max,
      ...(hint ? { hint } : {}),
      multiline,
    },
    commit,
    commit,
    (dirty) => Message.FieldDirty({ id, dirty }),
  );
}

function projectOptions(h: Html.H<Msg>, project: Bank.Project, tree: Tree.BankTree) {
  return Shared.bankSection(
    h,
    'Project',
    h.div.class('@container flex flex-col gap-4').children(
      h.div.class('grid grid-cols-1 gap-4 @md:grid-cols-2').children(
        h.div
          .class('min-w-0')
          .children(projectField(h, project, 'name', 'Name', Limits.bankLimits.name)),
        h.div.class('flex min-w-0 flex-col gap-1.5 text-label').children(
          uiLabel(h, { htmlFor: 'project-role' }).children('Role'),
          nativeSelect(h, {
            value: project.roleId,
            attrs: { id: 'project-role', 'aria-label': 'Role' },
            onChange: (value) =>
              Message.Changed({ change: Change.Edited({ field: 'roleId', value }) }),
            children: [
              ...tree.roles.map(({ role }) => ({
                value: role.id,
                label: RoleKind.isSideRole(role)
                  ? `${role.employer.trim() || 'Untitled'} (side project)`
                  : role.employer.trim() || 'Untitled role',
              })),
              { value: '', label: 'No employer' },
            ],
          }),
        ),
      ),
      h.div.class('flex flex-wrap items-center gap-6').children(
        switchControl(h, {
          key: 'project-active',
          label: 'Actively working on',
          checked: project.active ?? false,
          onCheckedChange: (active) =>
            Message.Changed({ change: Change.ChangedActive({ active }) }),
        }),
        Shared.privacySwitch(h, {
          id: project.id,
          checked: project.private,
          pending: h.isRunning(SharedModel.BankPrivacy, { id: project.id }),
          hint: 'Keeps this project and its facts off your public page.',
          toggle: (value) => Message.ChangedPrivacy({ record: 'project', id: project.id, value }),
        }),
      ),
    ),
  );
}

function projectSkeleton<M>(h: Html.H<M>) {
  return h.div
    .key('project-skeleton')
    .attrs({ role: 'status', 'aria-label': 'Loading project' })
    .class('flex flex-col gap-5')
    .children(
      h.div
        .class('grid grid-cols-1 gap-4 @md:grid-cols-2')
        .children(
          h.div.class('min-w-0').children(skeleton(h, { height: 14 })),
          h.div.class('min-w-0').children(skeleton(h, { height: 14 })),
        ),
      skeleton(h, { height: 10, width: '50%' }),
      skeleton(h, { height: 24 }),
    );
}

function storyPanel(h: Html.H<Msg>, model: Model, project: Bank.Project) {
  return h.div
    .attr('data-outward-copy', 'true')
    .class('flex flex-col gap-4 pt-2')
    .children(
      Suggestions.carlParts.map((part) =>
        h.div
          .key(part)
          .class('flex flex-col gap-2')
          .children(
            projectField(
              h,
              project,
              part,
              Coach.partLabels[part],
              Limits.bankLimits.part,
              storyHints[part],
              true,
            ),
            Parts.wording(h, model, part, project.id, project[part], Coach.partLabels[part]),
          ),
      ),
    );
}

export const ProjectScreen = Html.component(ScreenModel.definition)
  .make({
    ...ScreenModel.logic,
    view: (h, model) => {
      const { tree } = model;
      if (!model.hydrated || !tree) {
        return Shared.bankPage(h, 'Project', projectSkeleton(h), { back: Shared.bankBack });
      }
      const node = Tree.projectsIn(tree).find(({ project }) => project.id === h.props.projectId);
      if (!node) {
        return Shared.bankPage(
          h,
          model.discarded ? 'Project removed' : 'Project not found',
          emptyState(h, {
            title: model.discarded
              ? 'This project was empty, so it was removed'
              : 'This project is not in your bank',
            description: model.discarded
              ? 'Add a project from its role when you are ready.'
              : 'The link may be old, or the project was deleted.',
            action: Shared.bankLink(h, Studio.studioPaths.bank, 'Open knowledge bank'),
          }),
          { back: Shared.bankBack },
        );
      }
      const { project, role, facts } = node;
      const back = role
        ? { href: Studio.studioPaths.role(role.id), label: role.employer.trim() || 'Untitled role' }
        : Shared.bankBack;
      return Shared.bankPage(
        h,
        project.name.trim() || 'Untitled project',
        [
          Shared.saveStatus(
            h,
            h.isRunning(ScreenModel.EditProject) ||
              h.isRunning(SharedModel.BankPrivacy) ||
              model.dirtyFields.length > 0,
            model.edited,
            model.error,
          ),
          projectOptions(h, project, tree),
          Shared.bankSection(
            h,
            'Scope',
            h.div.class('@container').children(
              h.div.class('grid grid-cols-1 gap-4 @md:grid-cols-3').children(
                scopeFields.map(({ field, label, hint }) =>
                  h.div
                    .key(field)
                    .class('min-w-0')
                    .children(
                      projectField(h, project, field, label, Limits.bankLimits.scope, hint),
                    ),
                ),
              ),
            ),
          ),
          Shared.coachList(h, Coach.projectChecks(project, facts)),
          model.stats &&
            (project.id === AgentStats.agentStatsProjectId || facts.some(AgentStats.isStatsFact)) &&
            BankScreenWeb.agentStatsPanel(h, model.stats),
          tabs(h, {
            key: project.id,
            value: ScreenModel.tabOf(h.props.tab),
            onSelect: (tab) => Message.SelectedTab({ tab }),
            tabs: [
              { value: 'story', label: 'Story', content: storyPanel(h, model, project) },
              { value: 'facts', label: 'Facts', content: Parts.factsPanel(h, model, node) },
              {
                value: 'technologies',
                label: 'Technologies',
                content: Parts.technologyPanel(h, model, project.id),
              },
            ],
          }),
          Shared.deleteControl(
            h,
            'Delete project',
            Array.isReadonlyArrayNonEmpty(facts)
              ? `Delete this project and its ${SharedModel.countLabel(facts.length, 'fact')}?`
              : 'Delete this project?',
            Message.Changed({ change: Change.Deleted() }),
            `delete-project-${project.id}`,
          ),
        ],
        { back },
      );
    },
  })
  .pipe(Component.provide(ScreenModel.layers));
