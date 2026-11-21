import { cn } from '@repo/design-system/ui/cn';
import { Platform } from 'react-native';

/** One choice of a select: the value it stores, and the words it shows. */
export type SelectOption = { readonly value: string; readonly label: string };

// The same box as a boxed text field: 44 px high, 16 px text so iOS Safari
// does not zoom, the strong edge and the focus shadow. The arrow is the
// browser's own, so a phone opens its own picker.
const shape = cn(
  'min-w-0 rounded-control border border-line-strong bg-surface font-sans text-fg',
  'outline-none transition-field duration-(--speed-quick) ease-out',
  'hover:border-fg-subtle focus-visible:border-focus focus-visible:shadow-focus',
  Platform.select({ web: 'cursor-pointer' }),
);

/**
 * The sizes of a select. `default` is the box of a field. `compact` sits in a
 * dense list row: 28 px with a mouse, with a quiet edge, and a 44 px box with
 * 16 px text on a touch screen.
 */
const sizes = {
  default: 'h-11 px-3 text-body',
  compact:
    'h-7 w-32 border-line px-2 text-caption pointer-coarse:h-11 pointer-coarse:w-38 pointer-coarse:px-2.5 pointer-coarse:text-body',
} as const;

/**
 * A choice of one value from a short fixed list, as the browser's own
 * select. It has no visible label of its own: the field around it names it
 * with `id` and a label element, or it takes an `aria-label`. `invalid`
 * draws the danger edge; the field around it writes the sentence. The first
 * option is often an empty one, such as "Month", for a value not set yet.
 */
export function Select({
  id,
  value,
  options,
  onChange,
  invalid = false,
  disabled = false,
  size = 'default',
  className,
  'aria-label': ariaLabel,
  'aria-describedby': describedBy,
}: {
  readonly id?: string;
  readonly value: string;
  readonly options: ReadonlyArray<SelectOption>;
  readonly onChange: (value: string) => void;
  readonly invalid?: boolean;
  readonly disabled?: boolean;
  readonly size?: keyof typeof sizes;
  readonly className?: string;
  readonly 'aria-label'?: string;
  readonly 'aria-describedby'?: string;
}) {
  return (
    <select
      id={id}
      value={value}
      disabled={disabled}
      aria-label={ariaLabel}
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      onChange={(event) => onChange(event.currentTarget.value)}
      className={cn(
        shape,
        sizes[size],
        invalid && 'border-danger',
        disabled && 'cursor-not-allowed border-line bg-bg text-fg-muted',
        className,
      )}
    >
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
