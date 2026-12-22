import * as Studio from '@features/studio/gate';
import * as ScreenModel from '@features/studio/model/bank-screen';
import * as Checks from '@repo/bank/contract/checks';
import type * as Coach from '@repo/bank/contract/coach';
import { button } from '@repo/design-system/ui/web/button';
import { heading } from '@repo/design-system/ui/web/heading';
import { input } from '@repo/design-system/ui/web/input';
import { label } from '@repo/design-system/ui/web/label';
import { nativeSelect } from '@repo/design-system/ui/web/native-select';
import { switchControl } from '@repo/design-system/ui/web/switch';
import { text } from '@repo/design-system/ui/web/text';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Typography from '@repo/design-system/ui/web/typography';
import { Array } from 'effect';
import type { View } from 'effect/ui';
import { Component } from 'effect/ui';
import { Html } from 'effect/ui/html';

const { countLabel } = ScreenModel;
export { countLabel };

export function bankLink<M>(h: Html.H<M>, href: string, textLabel: string) {
  return button(h, {
    variant: 'secondary',
    element: h.a.attr('href', href),
    label: textLabel,
    size: 'sm',
  });
}

export function bankPage<M, R>(
  h: Html.H<M>,
  title: string,
  content: View.Input<M, R>,
  options: { back?: { href: string; label: string }; actions?: View.Input<M, R> } = {},
) {
  return h.main
    .class('workspace-collection flex flex-col gap-5')
    .children(
      h.header
        .class('workspace-header flex flex-wrap items-end justify-between gap-3')
        .children(
          h.div.children(
            options.back &&
              h.a
                .attr('href', options.back.href)
                .class('text-label text-fg-muted underline')
                .children(options.back.label),
            heading(h, 1).children(title),
          ),
          options.actions,
        ),
      options.back
        ? h.div.class('mx-auto flex w-full max-w-xl flex-col gap-5').children(content)
        : content,
    );
}

export const bankBack = { href: Studio.studioPaths.bank, label: 'Knowledge bank' };

export function bankSection<M, R>(
  h: Html.H<M>,
  title: string,
  content: View.Input<M, R>,
  actions?: View.Input<M, R>,
) {
  return h.section
    .class('flex flex-col gap-3 border-t border-line pt-4')
    .children(
      h.div
        .class('flex flex-wrap items-center justify-between gap-2')
        .children(heading(h, 2).children(title), actions),
      content,
    );
}

export function saveStatus<M>(
  h: Html.H<M>,
  pending: boolean,
  edited: boolean,
  error: string | null,
) {
  let line = 'Changes save as you type.';
  if (error) {
    line = `Not saved. ${error}`;
  } else if (pending) {
    line = 'Saving…';
  } else if (edited) {
    line = 'All changes saved';
  }
  return h.div
    .attrs({ role: 'status', 'aria-live': 'polite' })
    .class('min-h-6')
    .children(Typography.muted(h).children(line));
}

export function privacySwitch<M>(
  h: Html.H<M>,
  options: {
    id: string;
    checked: boolean;
    pending: boolean;
    hint: string;
    toggle: (value: boolean) => M;
  },
) {
  const hint = `bank-private-${options.id}`;
  return h.div.class('flex flex-col gap-1').children(
    switchControl(h, {
      key: options.id,
      label: 'Private',
      checked: options.checked,
      disabled: options.pending,
      attrs: { 'aria-describedby': hint },
      onCheckedChange: options.toggle,
    }),
    Typography.muted(h)
      .attr('id', hint)
      .children(
        options.pending
          ? 'Saving. Your public page follows the mark once it is saved.'
          : options.hint,
      ),
  );
}

export function coachList<M>(h: Html.H<M>, checks: ReadonlyArray<Coach.CoachCheck>, done: string) {
  return bankSection(
    h,
    'Writing coach',
    Array.isReadonlyArrayNonEmpty(checks)
      ? h.div
          .attrs({ role: 'list' })
          .class('flex flex-col gap-2')
          .children(
            checks.map(({ key, problem, fix }) =>
              h.div
                .attrs({ role: 'listitem' })
                .key(key)
                .children(text(h).children(problem), Typography.muted(h).children(fix)),
            ),
          )
      : Typography.muted(h).children(done),
  );
}

export function deleteControl<M>(h: Html.H<M>, textLabel: string, question: string, confirm: M) {
  return h.details.class('flex flex-col gap-2').children(
    h.summary.class('cursor-pointer text-label').children(textLabel),
    h.div.class('py-2').children(text(h).children(question)),
    button(h, {
      label: 'Delete',
      accessibleName: textLabel,
      size: 'sm',
      variant: 'destructive',
      onPress: confirm,
    }),
  );
}

const typedField = ({ value }: { value: string }) => ScreenModel.FieldMessage.Typed({ value });

const BankField = Html.component(ScreenModel.fieldDefinition).make({
  ...ScreenModel.fieldLogic,
  view: (h, { draft, focused }) => {
    const {
      id,
      label: fieldLabel,
      value,
      multiline,
      hint,
      placeholder,
      max,
      enter,
      error,
    } = h.props;
    const attrs: Html.Attributes = {
      id,
      name: 'value',
      placeholder,
      maxlength: max === undefined ? undefined : String(max),
      'aria-describedby':
        [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined,
      'aria-invalid': error ? 'true' : undefined,
    };
    const blurred = ScreenModel.FieldMessage.Blurred();
    const focus = ScreenModel.FieldMessage.Focused();
    const shown = (focused || error ? draft : null) ?? value;
    const control = multiline
      ? textarea(h)
          .attrs(attrs)
          .value(shown)
          .on('focus', focus)
          .on('input', typedField)
          .on('blur', blurred)
      : input(h)
          .attrs(attrs)
          .value(shown)
          .on('focus', focus)
          .on('input', typedField)
          .on('blur', blurred);
    const contents = [
      label(h, { htmlFor: id }).children(fieldLabel),
      hint && Typography.muted(h).attr('id', `${id}-hint`).children(hint),
      control,
      text(h).attr('id', `${id}-error`).attrs({ 'aria-live': 'polite' }).children(error),
    ];
    return enter
      ? h.form
          .class('flex flex-col gap-1')
          .on('submit', ({ fields }) =>
            ScreenModel.FieldMessage.Submitted({ value: fields['value'] ?? draft ?? value }),
          )
          .children(contents)
      : h.div.class('flex flex-col gap-1').children(contents);
  },
});

export function bankField<M>(
  h: Html.H<M>,
  props: typeof BankField.props.Type,
  change: (value: string) => M,
  submit = change,
) {
  return BankField(h, {
    key: props.id,
    props,
    onEmit: {
      Changed: ({ value }) => change(value),
      Submitted: ({ value }) => submit(value),
    },
  });
}

const BankMonth = Html.component(ScreenModel.monthDefinition).make({
  ...ScreenModel.monthLogic,
  view: (h, model) => {
    const { id, label: fieldLabel, value, error } = h.props;
    const { month, year } = ScreenModel.shownMonth(model, value);
    const problem = model.problem || error;
    const described = problem ? `${id}-error` : undefined;
    return h.fieldset.class('flex flex-col gap-1').children(
      h.legend.class('text-label font-medium').children(fieldLabel),
      h.div.class('flex flex-wrap gap-2').children(
        nativeSelect(h, {
          value: month,
          attrs: { 'aria-label': `${fieldLabel} month`, 'aria-describedby': described },
          onChange: (picked) => ScreenModel.MonthMessage.PickedMonth({ month: picked }),
          children: [
            { value: '', label: 'Month' },
            ...Checks.monthLabels.map((name, index) => ({
              value: String(index + 1),
              label: name,
            })),
          ],
        }),
        input(h)
          .class('w-24')
          .attrs({
            'aria-label': `${fieldLabel} year`,
            'aria-describedby': described,
            placeholder: 'Year',
            inputmode: 'numeric',
            maxlength: '4',
          })
          .value(year)
          .on('input', ({ value: typed }) => ScreenModel.MonthMessage.TypedYear({ year: typed }))
          .on('blur', ScreenModel.MonthMessage.Blurred()),
      ),
      text(h)
        .attrs({ id: `${id}-error`, 'aria-live': 'polite' })
        .children(problem),
    );
  },
});

export function bankMonth<M>(
  h: Html.H<M>,
  props: typeof ScreenModel.monthDefinition.props.Type,
  change: (value: string) => M,
) {
  return BankMonth(h, { key: props.id, props, onEmit: { Changed: ({ value }) => change(value) } });
}

export const BankImportReport = Html.component(ScreenModel.reportDefinition)
  .make({
    ...ScreenModel.reportLogic,
    view: (h, shown) =>
      h.div.attrs({ role: 'status', 'aria-live': 'polite' }).children(
        shown &&
          h.section.class('flex flex-col gap-2 rounded-surface border border-line p-4').children(
            heading(h, 2).children(shown.source ? `Imported from ${shown.source}` : 'Import'),
            shown.added && text(h).children(`Added ${shown.added}.`),
            shown.sending && text(h).children(`Sending ${shown.sending}…`),
            shown.missing &&
              text(h).children(`Not added: ${shown.missing}. Your pasted text is kept in Import.`),
            Array.isReadonlyArrayNonEmpty(shown.items) &&
              h.div
                .attrs({ role: 'list', 'aria-label': 'Not added' })
                .children(
                  shown.items.map((item) =>
                    h.div.attrs({ role: 'listitem' }).key(item.key).children(item.label),
                  ),
                ),
            h.div.class('flex flex-wrap gap-2').children(
              shown.missing &&
                button(h, {
                  variant: 'secondary',
                  label: 'Try again',
                  disabled: Boolean(shown.sending) || h.isRunning(ScreenModel.RetryImport),
                  onPress: ScreenModel.ReportMessage.Retried(),
                }),
              shown.missing && bankLink(h, shown.again, 'Back to the import'),
              button(h, {
                variant: 'secondary',
                label: 'Done',
                onPress: ScreenModel.ReportMessage.Closed(),
              }),
            ),
          ),
      ),
  })
  .pipe(Component.provide(ScreenModel.retryImportLayer));
