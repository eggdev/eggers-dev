import { cn, focusRing, pressable, pressOf } from '@repo/design-system/ui/cn';
import type { LinkableProps } from '@repo/design-system/ui/cn';
import { Text, TextClassContext } from '@repo/design-system/ui/text';
import type { ComponentProps, ReactNode } from 'react';
import { Platform, Pressable } from 'react-native';

type Variant = 'primary' | 'quiet' | 'danger';
type Size = 'default' | 'small' | 'compact' | 'icon';

const base = cn(
  'shrink-0 flex-row items-center justify-center rounded-control active:scale-98',
  pressable,
  focusRing,
);

const variants: Record<Variant, string> = {
  primary: cn(
    'bg-accent active:bg-accent-hover',
    Platform.select({ web: 'hover:bg-accent-hover' }),
  ),
  quiet: cn(
    'border border-line bg-surface active:bg-press',
    Platform.select({ web: 'hover:bg-hover' }),
  ),
  // The button that confirms a delete: a quiet surface with a danger edge and label, never the accent.
  danger: cn(
    'border border-danger bg-surface active:bg-press',
    Platform.select({ web: 'hover:bg-hover' }),
  ),
};

const labels: Record<Variant, string> = {
  primary: 'text-on-accent',
  quiet: 'text-fg',
  danger: 'text-danger',
};

// A disabled primary button takes muted roles. A faded accent reads as a
// muddy color, and its contrast changes with the surface under it.
const disabledVariants: Record<Variant, string> = {
  primary: 'bg-press',
  quiet: 'opacity-50',
  danger: 'opacity-50',
};

const disabledLabels: Record<Variant, string> = {
  primary: 'text-fg-subtle',
  quiet: 'text-fg',
  danger: 'text-danger',
};

// Each size reaches 44 px on a touch screen. With a mouse, `small` is 36 px,
// and `compact` and `icon` are 28 px, the size of an action in a panel bar.
// On native the smaller sizes reach 44 px through their hit area.
const sizes: Record<Size, string | undefined> = {
  default: 'h-11 px-4',
  small: Platform.select({ web: 'h-9 px-3 pointer-coarse:h-11', default: 'h-9 px-3' }),
  // On a touch screen a compact button draws 32 px, and an invisible edge
  // brings its target to 44 px, so a 44 px bar still has room around it.
  compact: Platform.select({
    web: 'relative h-7 gap-1.5 px-2.5 pointer-coarse:h-8 pointer-coarse:before:absolute pointer-coarse:before:-inset-1.5',
    default: 'h-9 gap-1.5 px-2.5',
  }),
  icon: Platform.select({ web: 'size-8 pointer-coarse:size-11', default: 'size-9' }),
};

/** The extra hit area that brings the smaller sizes to 44 px on native. */
const smallHitSlop = 4;

/**
 * The one button. A screen has one primary action; the others are quiet.
 * `danger` confirms a delete, and only `InlineConfirm` uses it. A
 * text child takes the label style of the variant. A `compact` button has the
 * dense text of a desktop bar. An `icon` button holds one icon, so it needs
 * an `aria-label` that names its action.
 */
export function Button({
  variant = 'quiet',
  size = 'default',
  disabled,
  hitSlop,
  className,
  children,
  onClick,
  onPress,
  ...props
}: Omit<ComponentProps<typeof Pressable>, 'children' | 'onPress'> &
  LinkableProps & {
    readonly variant?: Variant;
    readonly size?: Size;
    readonly children: ReactNode;
  }) {
  return (
    <TextClassContext.Provider value={disabled ? disabledLabels[variant] : labels[variant]}>
      <Pressable
        role="button"
        aria-disabled={Boolean(disabled)}
        disabled={disabled}
        hitSlop={hitSlop ?? (size === 'default' ? undefined : smallHitSlop)}
        className={cn(
          base,
          variants[variant],
          sizes[size],
          disabled &&
            cn(disabledVariants[variant], Platform.select({ web: 'pointer-events-none' })),
          className,
        )}
        {...props}
        onPress={pressOf({ onClick, onPress })}
      >
        {typeof children === 'string' ? (
          <Text variant={size === 'compact' ? 'caption' : 'label'} className="font-medium">
            {children}
          </Text>
        ) : (
          children
        )}
      </Pressable>
    </TextClassContext.Provider>
  );
}
