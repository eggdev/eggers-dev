import * as Studio from '@features/studio/gate';
import * as BankFields from '@features/studio/model/bank-fields';
import * as ScreenModel from '@features/studio/model/bank-screen';
import * as Checks from '@repo/bank/contract/checks';
import type * as Coach from '@repo/bank/contract/coach';
import * as Alert from '@repo/design-system/ui/web/alert';
import { button } from '@repo/design-system/ui/web/button';
import { collapsible } from '@repo/design-system/ui/web/collapsible';
import { field } from '@repo/design-system/ui/web/field';
import { heading } from '@repo/design-system/ui/web/heading';
import { icon } from '@repo/design-system/ui/web/icon';
import { iconButton } from '@repo/design-system/ui/web/icon-button';
import { input } from '@repo/design-system/ui/web/input';
import { nativeSelect } from '@repo/design-system/ui/web/native-select';
import { switchControl } from '@repo/design-system/ui/web/switch';
import { text } from '@repo/design-system/ui/web/text';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as WebTooltip from '@repo/design-system/ui/web/tooltip';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Workspace from '@repo/design-system/ui/web/workspace';
import { Array } from 'effect';
import type { View } from 'effect/ui';
import { Component } from 'effect/ui';
import { Html } from 'effect/ui/html';
import { Info } from 'lucide';

export function bankLink<M>(h: Html.H<M>, href: string, textLabel: string) {
  return button(h, {
    variant: 'secondary',
    element: h.a.attr('href', href),
    label: textLabel,
    size: 'sm',
  });
}

export function backLink<M>(h: Html.H<M>, href: string, textLabel: string) {
  return h.a
    .attr('href', href)
    .class('text-label text-fg-muted underline underline-offset-4')
    .children(textLabel);
}

export function helpTip<M>(h: Html.H<M>, key: string, topic: string, copy: string) {
  return WebTooltip.tooltip(h, {
    key,
    view: (tip) =>
      h.div.class('inline-flex items-center').children(
        tip
          .trigger(
            iconButton(h, {
              size: 'xs',
              ariaLabel: `Help for ${topic}`,
            }),
          )
          .children(icon(h, { icon: Info, size: 14 })),
        tip.content().children(copy),
      ),
  });
}

export function bankPage<M, R>(
  h: Html.H<M>,
  title: string,
  content: View.Input<M, R>,
  options: {
    back?: { href: string; label: string };
    actions?: View.Input<M, R>;
    count?: number;
  } = {},
) {
  return Workspace.collection(h, {
    title,
    ...(options.back ? { back: backLink(h, options.back.href, options.back.label) } : {}),
    ...(options.count === undefined ? {} : { count: options.count }),
    ...(options.actions === undefined ? {} : { action: options.actions }),
    children: content,
  });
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
  let line = '';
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
    .children(
      error
        ? Alert.alert(h, { variant: 'destructive', size: 'sm', description: line })
        : line && Typography.muted(h).children(line),
    );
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
  return h.div.class('flex flex-wrap items-center gap-2').children(
    switchControl(h, {
      key: options.id,
      label: 'Private',
      checked: options.checked,
      disabled: options.pending,
      onCheckedChange: options.toggle,
    }),
    helpTip(h, `bank-private-${options.id}`, 'Private', options.hint),
  );
}

export function coachList<M>(h: Html.H<M>, checks: ReadonlyArray<Coach.CoachCheck>) {
  return (
    Array.isReadonlyArrayNonEmpty(checks) &&
    bankSection(
      h,
      'Writing coach',
      h.div
        .attrs({ role: 'list' })
        .class('flex flex-col gap-2')
        .children(
          checks.map(({ key, problem, fix }) =>
            h.div
              .attrs({ role: 'listitem' })
              .key(key)
              .children(text(h).children(problem), Typography.muted(h).children(fix)),
          ),
        ),
    )
  );
}

export function deleteControl<M>(
  h: Html.H<M>,
  textLabel: string,
  question: string,
  confirm: M,
  key?: string,
) {
  return collapsible(h, {
    key: key ?? `delete-${textLabel}`,
    view: (panel) =>
      panel.root(h.div.class('flex flex-col items-start gap-2')).children(
        panel
          .trigger(button(h, { variant: 'ghost', size: 'sm', label: textLabel }))
          .class('text-fg-muted'),
        panel.content(h.div.class('flex flex-col items-start gap-2 pt-1')).children(
          text(h).children(question),
          button(h, {
            label: textLabel,
            size: 'sm',
            variant: 'destructive',
            onPress: confirm,
          }),
        ),
      ),
  });
}

const typedField = ({ value }: { value: string }) => BankFields.FieldMessage.Typed({ value });

const BankField = Html.component(BankFields.fieldDefinition).make({
  ...BankFields.fieldLogic,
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
      name: 'value',
      placeholder,
      maxlength: max === undefined ? undefined : String(max),
    };
    const blurred = BankFields.FieldMessage.Blurred();
    const focus = BankFields.FieldMessage.Focused();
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
    const wrapped = field(h, {
      label: fieldLabel,
      htmlFor: id,
      ...(hint ? { tooltip: hint } : {}),
      ...(error ? { error } : {}),
      children: control,
    });
    return enter
      ? h.form
          .class('w-full')
          .on('submit', ({ fields }) =>
            BankFields.FieldMessage.Submitted({ value: fields['value'] ?? draft ?? value }),
          )
          .children(wrapped)
      : wrapped;
  },
});

export function bankField<M>(
  h: Html.H<M>,
  props: typeof BankField.props.Type,
  change: (value: string) => M,
  submit = change,
  onDirty?: (dirty: boolean) => M,
) {
  return BankField(h, {
    key: props.id,
    props,
    onEmit: {
      Changed: ({ value }) => change(value),
      Submitted: ({ value }) => submit(value),
      Dirty: ({ dirty }) => onDirty?.(dirty),
    },
  });
}

const BankMonth = Html.component(BankFields.monthDefinition).make({
  ...BankFields.monthLogic,
  view: (h, model) => {
    const { id, label: fieldLabel, value, error } = h.props;
    const { month, year } = BankFields.shownMonth(model, value);
    const problem = model.problem || error;
    const described = problem ? `${id}-error` : undefined;
    return h.fieldset.class('flex flex-col gap-1').children(
      h.legend.class('text-label font-medium').children(fieldLabel),
      h.div.class('flex flex-wrap gap-2').children(
        nativeSelect(h, {
          value: month,
          attrs: { 'aria-label': `${fieldLabel} month`, 'aria-describedby': described },
          onChange: (picked) => BankFields.MonthMessage.PickedMonth({ month: picked }),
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
          .on('input', ({ value: typed }) => BankFields.MonthMessage.TypedYear({ year: typed }))
          .on('blur', BankFields.MonthMessage.Blurred()),
      ),
      h.div
        .attrs({ id: `${id}-error`, role: 'alert', 'aria-live': 'polite' })
        .class('text-caption text-error-fg')
        .children(problem),
    );
  },
});

export function bankMonth<M>(
  h: Html.H<M>,
  props: typeof BankFields.monthDefinition.props.Type,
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
          h.section.class('flex flex-col gap-2 border-b border-line pb-4').children(
            heading(h, 2).children(shown.source ? `Imported from ${shown.source}` : 'Import'),
            (shown.added || shown.sending) &&
              text(h).children(
                [
                  shown.added ? `Added ${shown.added}.` : '',
                  shown.sending ? `Sending ${shown.sending}…` : '',
                ]
                  .filter(Boolean)
                  .join(' '),
              ),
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
              shown.missing && bankLink(h, shown.again, 'Back to import'),
              button(h, {
                variant: 'secondary',
                label: 'Dismiss',
                onPress: ScreenModel.ReportMessage.Closed(),
              }),
            ),
          ),
      ),
  })
  .pipe(Component.provide(ScreenModel.retryImportLayer));
