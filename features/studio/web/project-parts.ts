import * as SharedModel from '@features/studio/model/bank-screen';
import * as ScreenModel from '@features/studio/model/project-screen';
import * as Shared from '@features/studio/web/bank-parts';
import * as AgentStats from '@repo/bank/contract/agent-stats';
import type * as Bank from '@repo/bank/contract/bank';
import * as Coach from '@repo/bank/contract/coach';
import * as Limits from '@repo/bank/contract/limits';
import * as Suggestions from '@repo/bank/contract/suggestions';
import * as Technologies from '@repo/bank/contract/technologies';
import type * as Tree from '@repo/bank/contract/tree';
import * as Alert from '@repo/design-system/ui/web/alert';
import { button } from '@repo/design-system/ui/web/button';
import { field as dsField } from '@repo/design-system/ui/web/field';
import { input } from '@repo/design-system/ui/web/input';
import { text } from '@repo/design-system/ui/web/text';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Return from '@repo/jobs/ui/resume-return';
import { Array } from 'effect';
import type { Html } from 'effect/ui/html';

const { Message, Change } = ScreenModel;
type Msg = typeof Message.Type;
type Model = typeof ScreenModel.definition.model.Type;
const factCap = 8;
const techTagClass = 'rounded-control bg-surface-raised px-2 py-0.5 text-caption text-fg';
const addTechnology = (name: string) =>
  Message.Changed({ change: Change.AddedTechnology({ name }) });

export function wording(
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
  const dismiss = (size?: 'sm') =>
    button(h, {
      variant: 'ghost',
      ...(size ? { size } : {}),
      label: 'Dismiss',
      onPress: Message.Changed({ change: Change.DismissedWording({ id }) }),
    });
  if (suggestion?.state === 'ready') {
    const revision = `${id}:${suggestion.updatedAt}`;
    const draft = model.suggestionText[revision] ?? suggestion.text;
    return h.div.class('flex flex-col gap-2').children(
      dsField(h, {
        label: `Suggested ${name}`,
        htmlFor: `${id}-suggested`,
        children: textarea(h)
          .attrs({ maxlength: String(Limits.bankLimits.part) })
          .value(draft)
          .on('input', ({ value }) => Message.EditedSuggestion({ id: revision, value })),
      }),
      h.div.class('flex flex-wrap gap-2').children(
        button(h, {
          variant: 'secondary',
          label: 'Accept wording',
          disabled: !draft.trim(),
          onPress: Message.Changed({ change: Change.AcceptedWording({ id, text: draft }) }),
        }),
        dismiss(),
      ),
    );
  }
  if (!valueText.trim() && suggestion?.state !== 'failed') {
    return null;
  }
  const writing = pending || suggestion?.state === 'writing';
  const action = writing ? 'Writing suggestion' : 'Suggest stronger wording';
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
          Alert.alert(h, {
            variant: 'destructive',
            size: 'sm',
            description: Coach.suggestionProblem(suggestion.problem),
          }),
          dismiss('sm'),
        ),
    ),
  );
}

function factRow(h: Html.H<Msg>, model: Model, fact: Bank.Fact, number: number) {
  const statsFact = AgentStats.isStatsFact(fact);
  const edit = (factText: string, next: boolean) =>
    Message.Changed({ change: Change.EditedFact({ id: fact.id, text: factText, next }) });
  return h.div
    .attrs({ role: 'listitem' })
    .key(fact.id)
    .attrs({ tabindex: '-1', id: statsFact ? `fact-${fact.id}` : undefined })
    .onMount(Return.reveal({ id: `fact-${fact.id}` }))
    .class('flex flex-col gap-2 border-b border-line py-3 last:border-b-0')
    .children(
      statsFact
        ? h.div
            .attrs({ role: 'group', 'aria-label': `Fact ${number}` })
            .children(
              text(h).children(fact.text),
              Typography.muted(h).children('Updated automatically from usage'),
            )
        : h.div.attr('data-outward-copy', 'true').children(
            Shared.bankField(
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
              (dirty) => Message.FieldDirty({ id: `fact-${fact.id}`, dirty }),
            ),
          ),
      h.div.class('flex flex-wrap items-center gap-3').children(
        button(h, {
          variant: fact.private ? 'secondary' : 'ghost',
          label: 'Private',
          accessibleName: `Keep fact ${number} private`,
          size: 'sm',
          disabled: h.isRunning(SharedModel.BankPrivacy, { id: fact.id }),
          onPress: Message.ChangedPrivacy({ record: 'fact', id: fact.id, value: !fact.private }),
        }).attr('aria-pressed', fact.private ? 'true' : 'false'),
        Shared.deleteControl(
          h,
          `Delete fact ${number}`,
          statsFact
            ? 'Delete this fact? The daily refresh will not add it back.'
            : 'Delete this fact?',
          Message.Changed({ change: Change.DeletedFact({ id: fact.id }) }),
          `delete-fact-${fact.id}`,
        ),
      ),
      !statsFact &&
        fact.text.trim() &&
        wording(h, model, 'fact', fact.id, fact.text, `fact ${number}`),
    );
}

export function factsPanel(
  h: Html.H<Msg>,
  model: Model,
  node: Tree.ProjectNode & { role: Bank.Role | null },
) {
  const hidden = node.role?.private
    ? `Its role, ${node.role.employer.trim() || 'Untitled role'}, is private, so this project stays off your public page.`
    : node.project.private && 'This project is private, so its facts stay off your public page.';
  const total = node.facts.length;
  const visible = model.showAllFacts
    ? node.facts
    : node.facts.filter(
        (fact, index) =>
          index < factCap ||
          (typeof location !== 'undefined' &&
            location.hash === `#fact-${encodeURIComponent(fact.id)}`),
      );
  return h.div.class('flex flex-col gap-3').children(
    hidden && Alert.alert(h, { size: 'sm', description: hidden }),
    h.div
      .attrs({ role: 'list', 'aria-label': 'Facts' })
      .class('flex flex-col')
      .children(visible.map((fact, index) => factRow(h, model, fact, index + 1))),
    total > factCap &&
      button(h, {
        variant: 'ghost',
        size: 'sm',
        className: 'self-start',
        label: model.showAllFacts ? 'Show fewer facts' : `Show all ${total} facts`,
        onPress: Message.ToggledAllFacts(),
      }),
    button(h, {
      variant: 'secondary',
      label: 'Add a fact',
      size: 'sm',
      className: 'self-start',
      onPress: Message.Changed({ change: Change.AddedFact() }),
    }),
  );
}

export function technologyPanel(h: Html.H<Msg>, model: Model, projectId: string) {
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
  return h.div.class('flex flex-col gap-4').children(
    h.form
      .class('flex flex-wrap items-end gap-2')
      .on('submit', ({ fields }) => addTechnology(fields['technology'] ?? ''))
      .children(
        h.div.class('min-w-0 flex-1').children(
          dsField(h, {
            label: 'Add a technology',
            htmlFor: 'project-technology',
            children: input(h)
              .attrs({
                name: 'technology',
                maxlength: String(Limits.bankLimits.technology),
                autocomplete: 'off',
              })
              .value(model.technology)
              .on('input', ({ value }) => Message.TypedTechnology({ value })),
          }),
        ),
        button(h, {
          variant: 'secondary',
          label: 'Add technology',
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
                  h.span.class(techTagClass).children(item.name),
                  modify(item.id, 'remove', `Remove ${item.name}`),
                ),
            ),
          )
      : Typography.muted(h).children('No technologies added yet.'),
    Array.isReadonlyArrayNonEmpty(suggested) &&
      h.div.class('flex flex-col gap-2').children(
        Typography.h3(h).children('Suggested from your words'),
        h.div
          .attrs({ role: 'list', 'aria-label': 'Suggested technologies' })
          .class('flex flex-col gap-2')
          .children(
            suggested.map((item) =>
              h.div
                .attrs({ role: 'listitem' })
                .key(item.id)
                .class('flex flex-wrap items-center gap-2')
                .children(
                  h.span.class(techTagClass).children(item.name),
                  h.span.class('text-caption text-fg-muted').children(item.evidence),
                  modify(item.id, 'confirm', `Confirm ${item.name}`),
                  modify(item.id, 'dismiss', `Dismiss ${item.name}`),
                ),
            ),
          ),
      ),
  );
}
