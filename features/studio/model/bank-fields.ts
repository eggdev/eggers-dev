import * as Blank from '@features/studio/model/blank-records';
import type { Update } from '@repo/application/ui/update';
import * as Checks from '@repo/bank/contract/checks';
import { Effect, Schema, Stream } from 'effect';
import { Command, Component, Subscription, UiSchema } from 'effect/ui';

export const FieldMessage = UiSchema.TaggedEnum({
  Typed: { value: Schema.String },
  Focused: {},
  Committed: { value: Schema.String },
  Blurred: {},
  Submitted: { value: Schema.String },
});
const FieldEvent = UiSchema.TaggedEnum({
  Changed: { value: Schema.String },
  Submitted: { value: Schema.String },
  Dirty: { dirty: Schema.Boolean },
});

export const fieldDefinition = {
  restore: false,
  name: 'BankField',
  props: Schema.Struct({
    id: Schema.String,
    label: Schema.String,
    value: Schema.String,
    hint: Schema.optionalKey(Schema.String),
    placeholder: Schema.optionalKey(Schema.String),
    max: Schema.optionalKey(Schema.Int),
    multiline: Schema.optionalKey(Schema.Boolean),
    enter: Schema.optionalKey(Schema.Boolean),
    error: Schema.optionalKey(Schema.String),
    track: Schema.optionalKey(Schema.String),
  }),
  model: Schema.Struct({
    draft: Schema.NullOr(Schema.String),
    sent: Schema.NullOr(Schema.String),
    focused: Schema.Boolean,
  }),
  message: FieldMessage,
  events: FieldEvent,
} satisfies globalThis.Record<string, unknown> & { readonly restore: false };
const fieldDef = Component.define(fieldDefinition);
const TouchBankRecord = Command.make(
  'Studio/Bank/TouchRecord',
  {
    args: { id: Schema.String },
  },
  ({ id }) =>
    Effect.as(
      Effect.sync(() => Blank.markTouched(id)),
      Component.noop,
    ),
);
const isFieldDirty = (draft: string | null, sent: string | null, value: string) =>
  draft !== null && draft !== (sent ?? value);

export const fieldLogic = {
  init: fieldDef.init(() => ({ draft: null, sent: null, focused: false })),
  update: {
    Focused: ($: Update<typeof fieldDef>) => {
      // WebKit can refocus a moved input without first blurring it.
      if ($.model.focused) {
        return $;
      }
      return $.evolve({
        draft: $.props.error ? $.model.draft : null,
        sent: null,
        focused: true,
      });
    },
    Typed: ($: Update<typeof fieldDef>, { value }: typeof FieldMessage.cases.Typed.Type) => {
      const wasDirty = isFieldDirty($.model.draft, $.model.sent, $.props.value);
      const nowDirty = value !== ($.model.sent ?? $.props.value);
      const next = $.evolve({ draft: value, focused: true });
      const touched =
        $.model.draft === null && $.props.track
          ? next.run(TouchBankRecord.make({ id: $.props.track }))
          : next;
      return nowDirty === wasDirty ? touched : touched.emit(FieldEvent.Dirty({ dirty: nowDirty }));
    },
    Committed: ($: Update<typeof fieldDef>, { value }: typeof FieldMessage.cases.Committed.Type) =>
      value !== $.model.draft || value === ($.model.sent ?? $.props.value)
        ? $
        : $.evolve({ sent: value }).emit(FieldEvent.Changed({ value })),
    Blurred: ($: Update<typeof fieldDef>) => {
      const value = $.model.draft;
      const wasDirty = isFieldDirty($.model.draft, $.model.sent, $.props.value);
      const next = $.evolve({ focused: false, sent: value });
      if (value === null || value === ($.model.sent ?? $.props.value)) {
        return wasDirty ? next.emit(FieldEvent.Dirty({ dirty: false })) : next;
      }
      return next.emit(FieldEvent.Changed({ value }));
    },
    Submitted: ($: Update<typeof fieldDef>, { value }: typeof FieldMessage.cases.Submitted.Type) =>
      $.evolve({ draft: value, sent: value }).emit(FieldEvent.Submitted({ value })),
  },
  subscriptions: fieldDef.subscriptions(({ model, props }) =>
    model.focused && model.draft !== null && model.draft !== (model.sent ?? props.value)
      ? [
          Subscription.make('bank-field-save', model.draft, (value) =>
            Stream.fromEffect(
              Effect.as(Effect.sleep('350 millis'), FieldMessage.Committed({ value })),
            ),
          ),
        ]
      : [],
  ),
};

function splitMonth(value: string) {
  const parsed = Checks.partsOf(value);
  return parsed
    ? { month: String(parsed.month), year: String(parsed.year) }
    : { month: '', year: '' };
}

function dateDraft(month: string, year: string) {
  if (!month && !year) {
    return { value: '', problem: '' };
  }
  if (!month) {
    return { value: null, problem: 'Choose the month too.' };
  }
  if (!/^\d{4}$/u.test(year)) {
    return { value: null, problem: 'Type the year with four digits, such as 2021.' };
  }
  const value = Checks.monthOf(Number(year), Number(month));
  return { value, problem: Checks.monthProblem(value) ?? '' };
}

export const MonthMessage = UiSchema.TaggedEnum({
  PickedMonth: { month: Schema.String },
  TypedYear: { year: Schema.String },
  Blurred: {},
});
const MonthEvent = UiSchema.TaggedEnum({ Changed: { value: Schema.String } });
export const monthDefinition = {
  restore: false,
  name: 'BankMonth',
  props: Schema.Struct({
    id: Schema.String,
    label: Schema.String,
    value: Schema.String,
    error: Schema.optionalKey(Schema.String),
    track: Schema.optionalKey(Schema.String),
  }),
  model: Schema.Struct({
    month: Schema.NullOr(Schema.String),
    year: Schema.NullOr(Schema.String),
    problem: Schema.String,
  }),
  message: MonthMessage,
  events: MonthEvent,
} satisfies globalThis.Record<string, unknown> & { readonly restore: false };
const Month = Component.define(monthDefinition);

export function shownMonth(model: typeof monthDefinition.model.Type, value: string) {
  const initial = splitMonth(value);
  return { month: model.month ?? initial.month, year: model.year ?? initial.year };
}

function updateMonth($: Update<typeof Month>, month: string, year: string) {
  const next = $.evolve({ month, year, problem: '' });
  const keep =
    $.props.track && $.model.month === null && $.model.year === null
      ? next.run(TouchBankRecord.make({ id: $.props.track }))
      : next;
  const { value, problem } = dateDraft(month, year);
  return value !== null && value !== $.props.value && !problem
    ? keep.emit(MonthEvent.Changed({ value }))
    : keep;
}

export const monthLogic = {
  init: Month.init(() => ({ month: null, year: null, problem: '' })),
  update: {
    PickedMonth: ($: Update<typeof Month>, { month }: typeof MonthMessage.cases.PickedMonth.Type) =>
      updateMonth($, month, shownMonth($.model, $.props.value).year),
    TypedYear: ($: Update<typeof Month>, { year }: typeof MonthMessage.cases.TypedYear.Type) =>
      updateMonth($, shownMonth($.model, $.props.value).month, year),
    Blurred: ($: Update<typeof Month>) => {
      const { month, year } = shownMonth($.model, $.props.value);
      return $.evolve({ problem: dateDraft(month, year).problem });
    },
  },
};
