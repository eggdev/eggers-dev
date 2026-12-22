import * as Studio from '@features/studio/gate';
import * as SharedModel from '@features/studio/model/bank-screen';
import * as ScreenModel from '@features/studio/model/project-screen';
import * as Shared from '@features/studio/web/bank';
import * as AgentStats from '@repo/bank/contract/agent-stats';
import type * as Bank from '@repo/bank/contract/bank';
import * as Coach from '@repo/bank/contract/coach';
import * as Limits from '@repo/bank/contract/limits';
import * as RoleKind from '@repo/bank/contract/role-kind';
import * as Suggestions from '@repo/bank/contract/suggestions';
import * as Technologies from '@repo/bank/contract/technologies';
import * as Tree from '@repo/bank/contract/tree';
import { badge } from '@repo/design-system/ui/web/badge';
import { button } from '@repo/design-system/ui/web/button';
import { emptyState } from '@repo/design-system/ui/web/empty-state';
import { input } from '@repo/design-system/ui/web/input';
import { label } from '@repo/design-system/ui/web/label';
import { nativeSelect } from '@repo/design-system/ui/web/native-select';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import { switchControl } from '@repo/design-system/ui/web/switch';
import { tabs } from '@repo/design-system/ui/web/tabs';
import { text } from '@repo/design-system/ui/web/text';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Typography from '@repo/design-system/ui/web/typography';
import { Array } from 'effect';
import { Component } from 'effect/ui';
import { Html } from 'effect/ui/html';

const { Message, Change } = ScreenModel;
type Msg = typeof Message.Type;
type Model = typeof ScreenModel.definition.model.Type;

const storyHints: globalThis.Record<Suggestions.CarlPart, string> = {
  context: 'The situation, and why the work mattered.',
  action: 'What you did yourself. Say "I" for your part.',
  result: 'What changed, and by how much. A number helps.',
  learning: 'What you learned, and what you do differently now.',
};

function projectField(
  h: Html.H<Msg>,
  project: Bank.Project,
  field: typeof ScreenModel.projectField.Type,
  textLabel: string,
  max: number,
  hint: string,
  multiline = false,
) {
  return Shared.bankField(
    h,
    {
      id: `project-${field}`,
      label: textLabel,
      value: project[field] ?? '',
      track: project.id,
      max,
      hint,
      multiline,
    },
    (value) => Message.Changed({ change: Change.Edited({ field, value }) }),
  );
}

function wording(
  h: Html.H<Msg>,
  model: Model,
  part: Suggestions.SuggestionPart,
  recordId: string,
  valueText: string,
  name: string,
) {
  const id = Suggestions.suggestionIdOf(part, recordId);
  const suggestion = Coach.currentSuggestion(
    model.suggestions.find((item) => item.id === id),
    valueText,
  );
  const pending = h.isRunning(ScreenModel.EditProject, { group: `suggest-${part}-${recordId}` });
  if (suggestion?.state === 'ready') {
    const revision = `${id}:${suggestion.updatedAt}`;
    const draft = model.suggestionText[revision] ?? suggestion.text;
    const suggestedId = `${id}-suggested`;
    return h.div.class('flex flex-col gap-2').children(
      h.div.class('flex flex-col gap-1').children(
        label(h, { htmlFor: suggestedId }).children(`Suggested ${name}`),
        textarea(h)
          .attrs({ id: suggestedId, maxlength: String(Limits.bankLimits.part) })
          .value(draft)
          .on('input', ({ value }) => Message.EditedSuggestion({ id: revision, value })),
      ),
      h.div.class('flex flex-wrap gap-2').children(
        button(h, {
          variant: 'secondary',
          label: 'Accept',
          disabled: !draft.trim(),
          onPress: Message.Changed({ change: Change.AcceptedWording({ id, text: draft }) }),
        }),
        button(h, {
          variant: 'ghost',
          label: 'Dismiss',
          onPress: Message.Changed({ change: Change.DismissedWording({ id }) }),
        }),
      ),
    );
  }
  const writing = pending || suggestion?.state === 'writing';
  const action = writing ? 'Writing a suggestion' : 'Suggest stronger wording';
  return h.div.class('flex flex-wrap items-center gap-2').children(
    button(h, {
      variant: 'ghost',
      size: 'sm',
      label: writing ? `${action}…` : action,
      accessibleName: `${action}: ${name}`,
      disabled: writing || !valueText.trim(),
      onPress: Message.Changed({ change: Change.AskedWording({ part, recordId }) }),
    }),
    h.div.attrs({ role: 'status', 'aria-live': 'polite' }).children(
      suggestion?.state === 'failed' &&
        h.div.class('flex flex-col gap-2').children(
          Typography.muted(h).children(Coach.suggestionProblem(suggestion.problem)),
          button(h, {
            variant: 'ghost',
            label: 'Dismiss',
            onPress: Message.Changed({ change: Change.DismissedWording({ id }) }),
          }),
        ),
    ),
    !valueText.trim() &&
      Typography.muted(h).children('Write it first. The studio rewords only what you wrote.'),
  );
}

function factsPanel(
  h: Html.H<Msg>,
  model: Model,
  node: Tree.ProjectNode & { role: Bank.Role | null },
) {
  const hidden = node.role?.private
    ? `Its role, ${node.role.employer.trim() || 'Untitled role'}, is private, so this project and its facts stay off your public page.`
    : node.project.private &&
      'This project is private, so none of its facts reach your public page.';
  return h.div.class('flex flex-col gap-3').children(
    hidden && Typography.muted(h).children(hidden),
    h.div
      .attrs({ role: 'list', 'aria-label': 'Facts' })
      .class('flex flex-col gap-2')
      .children(
        node.facts.map((fact, index) => {
          const number = index + 1;
          const statsFact = AgentStats.isStatsFact(fact);
          const edit = (factText: string, next: boolean) =>
            Message.Changed({ change: Change.EditedFact({ id: fact.id, text: factText, next }) });
          const privacyLabel = `Keep fact ${number} private`;
          return h.div
            .attrs({ role: 'listitem' })
            .key(fact.id)
            .class('flex flex-col gap-2 rounded-surface border border-line p-3')
            .children(
              statsFact
                ? h.div
                    .attrs({ role: 'group', 'aria-label': `Fact ${number}` })
                    .children(
                      text(h).children(fact.text),
                      Typography.muted(h).children('Kept up to date from your agent use'),
                    )
                : Shared.bankField(
                    h,
                    {
                      id: `fact-${fact.id}`,
                      label: `Fact ${number}`,
                      value: fact.text,
                      max: Limits.bankLimits.fact,
                      placeholder: 'Write one true sentence',
                      enter: true,
                    },
                    (factText) => edit(factText, false),
                    (factText) => edit(factText, true),
                  ),
              h.div.class('flex flex-wrap items-center gap-3').children(
                button(h, {
                  variant: fact.private ? 'secondary' : 'ghost',
                  label: 'Private',
                  accessibleName: privacyLabel,
                  size: 'sm',
                  disabled: h.isRunning(SharedModel.BankPrivacy, { id: fact.id }),
                  onPress: Message.ChangedPrivacy({
                    record: 'fact',
                    id: fact.id,
                    value: !fact.private,
                  }),
                }).attr('aria-pressed', fact.private ? 'true' : 'false'),
                Shared.deleteControl(
                  h,
                  `Delete fact ${number}`,
                  statsFact
                    ? 'Delete this fact? The daily refresh will not add it back.'
                    : 'Delete this fact?',
                  Message.Changed({ change: Change.DeletedFact({ id: fact.id }) }),
                ),
              ),
              !statsFact &&
                fact.text.trim() &&
                wording(h, model, 'fact', fact.id, fact.text, `fact ${number}`),
            );
        }),
      ),
    button(h, {
      variant: 'secondary',
      label: 'Add a fact',
      size: 'sm',
      className: 'self-start',
      onPress: Message.Changed({ change: Change.AddedFact() }),
    }),
  );
}

const addTechnology = (name: string) =>
  Message.Changed({ change: Change.AddedTechnology({ name }) });

function technologyPanel(h: Html.H<Msg>, model: Model, projectId: string) {
  const all = model.technologies.filter((item) => item.projectId === projectId);
  const confirmed = all.filter((item) => item.status === 'confirmed');
  const suggested = all.filter((item) => item.status === 'suggested');
  const matches = Technologies.catalogMatches(
    model.technology,
    new Set(confirmed.map(Technologies.matchKeyOf)),
  );
  const modify = (id: string, action: 'confirm' | 'dismiss' | 'remove', textLabel: string) =>
    button(h, {
      variant: 'ghost',
      size: 'sm',
      label: textLabel,
      onPress: Message.Changed({ change: Change.ChangedTechnology({ id, action }) }),
    });
  return h.div.class('flex flex-col gap-3').children(
    h.form
      .class('flex flex-wrap items-end gap-2')
      .on('submit', ({ fields }) => addTechnology(fields['technology'] ?? ''))
      .children(
        h.div.class('flex flex-1 flex-col gap-1').children(
          label(h, { htmlFor: 'project-technology' }).children('Add a technology'),
          input(h)
            .attrs({
              id: 'project-technology',
              name: 'technology',
              maxlength: String(Limits.bankLimits.technology),
              autocomplete: 'off',
            })
            .value(model.technology)
            .on('input', ({ value }) => Message.TypedTechnology({ value })),
        ),
        button(h, {
          variant: 'secondary',
          label: 'Add',
          disabled: !model.technology.trim(),
          onPress: addTechnology(model.technology),
        }),
      ),
    Array.isReadonlyArrayNonEmpty(matches) &&
      h.div
        .attrs({ role: 'listbox', 'aria-label': 'Matching technologies' })
        .class('flex flex-wrap gap-2')
        .children(
          matches.map(({ key, name }) =>
            button(h, {
              variant: 'secondary',
              size: 'sm',
              label: name,
              onPress: addTechnology(name),
            })
              .key(key)
              .attrs({ role: 'option', 'aria-selected': 'false' }),
          ),
        ),
    Array.isReadonlyArrayNonEmpty(confirmed)
      ? h.div
          .attrs({ role: 'list', 'aria-label': 'Technologies' })
          .class('flex flex-wrap gap-2')
          .children(
            confirmed.map((item) =>
              h.div
                .attrs({ role: 'listitem' })
                .key(item.id)
                .class('flex items-center gap-1')
                .children(
                  badge(h).children(item.name),
                  modify(item.id, 'remove', `Remove ${item.name}`),
                ),
            ),
          )
      : Typography.muted(h).children(
          'No technologies yet. Only the ones you add or confirm count, for a fit rating and your resume.',
        ),
    Array.isReadonlyArrayNonEmpty(suggested) &&
      h.div.children(
        Typography.h3(h).children('Suggested from your words'),
        h.div.attrs({ role: 'list', 'aria-label': 'Suggested technologies' }).children(
          suggested.map((item) =>
            h.div
              .attrs({ role: 'listitem' })
              .key(item.id)
              .class('flex flex-wrap items-center gap-2')
              .children(
                badge(h).children(item.name),
                h.span.class('text-caption').children(item.evidence),
                modify(item.id, 'confirm', `Confirm ${item.name}`),
                modify(item.id, 'dismiss', `Dismiss ${item.name}`),
              ),
          ),
        ),
      ),
  );
}

function projectOptions(h: Html.H<Msg>, project: Bank.Project, tree: Tree.BankTree) {
  return Shared.bankSection(h, 'Project', [
    projectField(
      h,
      project,
      'name',
      'Name',
      Limits.bankLimits.name,
      'A short name that you would say aloud.',
    ),
    h.div.class('flex flex-col gap-1').children(
      label(h, { htmlFor: 'project-role' }).children('Role'),
      nativeSelect(h, {
        value: project.roleId,
        attrs: { id: 'project-role' },
        onChange: (value) => Message.Changed({ change: Change.Edited({ field: 'roleId', value }) }),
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
    switchControl(h, {
      key: 'project-active',
      label: 'Actively working on',
      checked: project.active ?? false,
      onCheckedChange: (active) => Message.Changed({ change: Change.ChangedActive({ active }) }),
    }),
    Shared.privacySwitch(h, {
      id: project.id,
      checked: project.private,
      pending: h.isRunning(SharedModel.BankPrivacy, { id: project.id }),
      hint: 'Keeps this project and its facts off your public page. The studio still uses them.',
      toggle: (value) => Message.ChangedPrivacy({ record: 'project', id: project.id, value }),
    }),
  ]);
}

export const ProjectScreen = Html.component(ScreenModel.definition)
  .make({
    ...ScreenModel.logic,
    view: (h, model) => {
      const { tree } = model;
      if (!tree) {
        return Shared.bankPage(h, 'Project', skeleton(h), { back: Shared.bankBack });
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
              ? 'You left it before typing anything. Add a project from its role when you are ready.'
              : 'The link may be old, or the project was deleted. Your projects are in the knowledge bank, under their roles.',
            action: Shared.bankLink(h, Studio.studioPaths.bank, 'Open the knowledge bank'),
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
          Typography.muted(h).children(
            'A named piece of work in four parts, with the facts that back it.',
          ),
          Shared.saveStatus(
            h,
            h.isRunning(ScreenModel.EditProject) || h.isRunning(SharedModel.BankPrivacy),
            model.edited,
            model.error,
          ),
          projectOptions(h, project, tree),
          Shared.bankSection(h, 'Scope', [
            Typography.muted(h).children(
              'Short lines. A recruiter reads the scope to judge the level of the work.',
            ),
            projectField(
              h,
              project,
              'teamSize',
              'Team size',
              Limits.bankLimits.scope,
              'How many people did the work, such as 6 engineers.',
            ),
            projectField(
              h,
              project,
              'partners',
              'Partner teams',
              Limits.bankLimits.scope,
              'The teams you worked with, such as Payments and Risk.',
            ),
            projectField(
              h,
              project,
              'reach',
              'Users or scale',
              Limits.bankLimits.scope,
              'Who or how much the work reached, such as 2 million monthly users.',
            ),
          ]),
          Shared.coachList(
            h,
            Coach.projectChecks(project, facts),
            'Each part reads the way recruiters look for it: a measured result, your own part, a scope and a lesson.',
          ),
          model.stats &&
            (project.id === AgentStats.agentStatsProjectId || facts.some(AgentStats.isStatsFact)) &&
            Shared.agentStatsPanel(h, model.stats),
          tabs(h, {
            key: project.id,
            value: model.tab,
            onSelect: (tab) => Message.SelectedTab({ tab }),
            tabs: [
              {
                value: 'story',
                label: 'Story',
                content: h.div.class('flex flex-col gap-3').children(
                  Suggestions.carlParts.map((part) =>
                    h.div
                      .key(part)
                      .class('flex flex-col gap-1')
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
                        wording(h, model, part, project.id, project[part], Coach.partLabels[part]),
                      ),
                  ),
                ),
              },
              { value: 'facts', label: 'Facts', content: factsPanel(h, model, node) },
              {
                value: 'technologies',
                label: 'Technologies',
                content: technologyPanel(h, model, project.id),
              },
            ],
          }),
          Shared.deleteControl(
            h,
            'Delete project',
            Array.isReadonlyArrayNonEmpty(facts)
              ? `Delete this project and its ${Shared.countLabel(facts.length, 'fact')}?`
              : 'Delete this project?',
            Message.Changed({ change: Change.Deleted() }),
          ),
        ],
        { back },
      );
    },
  })
  .pipe(Component.provide(ScreenModel.layers));
