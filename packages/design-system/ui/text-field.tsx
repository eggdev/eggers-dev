import { cn } from '@repo/design-system/ui/cn';
import { FieldLabel } from '@repo/design-system/ui/field-label';
import { Text } from '@repo/design-system/ui/text';
import type { ComponentProps, RefAttributes } from 'react';
import { useId, useState } from 'react';
import { Platform, TextInput, View } from 'react-native';
import type { NativeSyntheticEvent, TextInputKeyPressEventData } from 'react-native';

type Variant = 'boxed' | 'inline';

/**
 * The ARIA props of a field that drives a list of choices, as a combobox does.
 * React Native's types lack them; React Native Web writes them on the input,
 * and a device ignores them.
 */
type ListProps = {
  readonly 'aria-autocomplete'?: 'list';
  readonly 'aria-controls'?: string;
  readonly 'aria-activedescendant'?: string;
};

type InputProps = Omit<ComponentProps<typeof TextInput>, 'aria-label' | 'id'> &
  RefAttributes<TextInput> &
  ListProps;

// The text of a field is 16 px, so iOS Safari does not zoom when it takes the
// focus. The field draws its own focus state: native has no `:focus`.
const text = cn(
  'font-sans text-body text-fg placeholder:text-fg-muted',
  Platform.select({ web: 'outline-none transition-field duration-(--speed-quick) ease-out' }),
);

const shapes: Record<Variant, string> = {
  boxed: 'min-h-11 rounded-control border border-line-strong bg-surface px-3',
  inline: 'h-11 w-full rounded-control',
};

/** A boxed field of one line is 44 px high. A field of many lines starts at about five lines. */
const lines = {
  one: 'h-11',
  many: cn('min-h-32 py-2.5', Platform.select({ web: 'resize-y' })),
};

const focusedShapes: Record<Variant, string | undefined> = {
  boxed: cn('border-focus', Platform.select({ web: 'shadow-focus' })),
  inline: Platform.select({ web: 'shadow-focus' }),
};

/** The edge under the pointer, on the web. A touch screen keeps no hover. */
const hovered = Platform.select({ web: 'hover:border-fg-subtle' });

/** A field that the person cannot change: a flat fill, muted text and no hover. */
const disabledShape = cn(
  'border-line bg-bg text-fg-muted',
  Platform.select({ web: 'cursor-not-allowed' }),
);

/**
 * The mark beside an error: an exclamation point in a ring, in the danger
 * role. It is drawn here, not with `Icon`, so a screen with a field does not
 * load the icon drawings before its first paint.
 */
function ErrorMark() {
  return (
    <View
      aria-hidden
      className="size-4 items-center justify-center rounded-pill border-2 border-danger"
    >
      <Text variant="micro" tone="danger" className="leading-none font-bold">
        !
      </Text>
    </View>
  );
}

/**
 * The error line of a field: the mark and its sentence together, so the error
 * does not rest on color alone. `id` is what the field names in
 * `aria-describedby`. A field made of more than one control, such as a month
 * and a year, uses it under its controls.
 */
export function FieldError({ id, children }: { readonly id: string; readonly children: string }) {
  return (
    <View className="flex-row items-start gap-1.5">
      <View className="h-4.5 justify-center">
        <ErrorMark />
      </View>
      <Text nativeID={id} variant="caption" tone="danger" className="min-w-0 flex-1 text-pretty">
        {children}
      </Text>
    </View>
  );
}

/**
 * Whether a screen may move the focus into a field that the person did not
 * press, such as the first field of a new record. On the web a touch screen
 * would open its keyboard over the screen unasked, so only a fine pointer
 * may. A device app opens the keyboard for a new record, as its platform does.
 */
export function mayFocusField(wanted: boolean): boolean {
  if (!wanted || Platform.OS !== 'web') {
    return wanted;
  }
  return globalThis.matchMedia?.('(pointer: fine)').matches ?? false;
}

/** Cmd+Enter or Ctrl+Enter. The web gives the modifier keys with each key press. */
function isCommandEnter(event: NativeSyntheticEvent<TextInputKeyPressEventData>): boolean {
  const press: TextInputKeyPressEventData & { metaKey?: boolean; ctrlKey?: boolean } =
    event.nativeEvent;
  return press.key === 'Enter' && (press.metaKey === true || press.ctrlKey === true);
}

/** The classes of the input, from its variant and its state. */
function fieldShape(
  variant: Variant,
  state: {
    readonly multiline?: boolean | null;
    readonly focused: boolean;
    readonly error?: string;
    readonly disabled: boolean;
  },
) {
  const boxed = variant === 'boxed';
  const resting = !state.focused && !state.error && !state.disabled;
  return cn(
    text,
    shapes[variant],
    boxed && (state.multiline ? lines.many : lines.one),
    boxed && resting && hovered,
    state.focused && focusedShapes[variant],
    state.error && 'border-danger',
    state.disabled && disabledShape,
  );
}

/**
 * A text input. `boxed` shows its label above a bordered field, with an
 * optional `hint` under the label and an `error` under the field. A `note`
 * is a quiet line under the field, such as a count of characters; an error
 * takes its place. The error
 * draws a red edge, an icon and its sentence together, so it does not rest on
 * color alone, and the field names the hint and the error as its description.
 * `multiline` makes a field of many lines. `editable={false}` disables it.
 * `inline` edits text in place, such as a title in a list row: the field has
 * no border, and the label is its accessible name only. `onSubmit` sends the
 * form the field is in: Enter in a field of one line, and Cmd+Enter or
 * Ctrl+Enter in a field of many lines, where Enter starts a new line.
 */
export function TextField({
  label,
  hint,
  error,
  note,
  variant = 'boxed',
  className,
  multiline,
  editable,
  onFocus,
  onBlur,
  onSubmit,
  onSubmitEditing,
  onKeyPress,
  ...props
}: InputProps & {
  readonly label: string;
  readonly hint?: string;
  readonly error?: string;
  readonly note?: string;
  readonly variant?: Variant;
  readonly onSubmit?: () => void;
}) {
  const id = useId();
  const [focused, setFocused] = useState(false);
  const disabled = editable === false;
  const shownNote = error ? undefined : note;
  const described = [
    hint ? `${id}-hint` : '',
    error ? `${id}-error` : '',
    shownNote ? `${id}-note` : '',
  ]
    .filter(Boolean)
    .join(' ');
  const input = (
    <TextInput
      id={id}
      aria-label={label}
      aria-invalid={error ? true : undefined}
      aria-describedby={described || undefined}
      aria-disabled={disabled || undefined}
      multiline={multiline}
      editable={editable}
      textAlignVertical={multiline ? 'top' : undefined}
      className={cn(
        fieldShape(variant, { multiline, focused, error, disabled }),
        variant === 'inline' && className,
      )}
      onFocus={(event) => {
        setFocused(true);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setFocused(false);
        onBlur?.(event);
      }}
      // A field that sends its form keeps the focus, so the form can move it to an error.
      blurOnSubmit={onSubmit ? false : undefined}
      onSubmitEditing={(event) => {
        onSubmitEditing?.(event);
        if (!multiline) {
          onSubmit?.();
        }
      }}
      onKeyPress={(event) => {
        onKeyPress?.(event);
        if (multiline && onSubmit && isCommandEnter(event)) {
          event.preventDefault();
          onSubmit();
        }
      }}
      {...props}
    />
  );
  if (variant === 'inline') {
    return input;
  }
  return (
    <View className={cn('gap-1.5', className)}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      {hint ? (
        <Text nativeID={`${id}-hint`} variant="caption" tone="muted" className="-mt-1 text-pretty">
          {hint}
        </Text>
      ) : null}
      {input}
      {error ? <FieldError id={`${id}-error`}>{error}</FieldError> : null}
      {shownNote ? (
        <Text
          nativeID={`${id}-note`}
          variant="caption"
          tone="muted"
          className="text-pretty tabular-nums"
        >
          {shownNote}
        </Text>
      ) : null}
    </View>
  );
}
