import { cn, focusRing, focusRingInset, pressable, pressOf } from '@repo/design-system/ui/cn';
import type { LinkableProps } from '@repo/design-system/ui/cn';
import { Icon } from '@repo/design-system/ui/icon';
import type { IconName } from '@repo/design-system/ui/icon';
import { Text } from '@repo/design-system/ui/text';
import type { ComponentProps } from 'react';
import { createContext, useContext } from 'react';
import { Platform, Pressable, View } from 'react-native';

/**
 * Where a `Nav` sits: `side` is a column beside the content, `tab` is a bar
 * across the foot of a phone screen, and `top` is a row of views in a bar at
 * the top of a panel.
 */
type Variant = 'side' | 'tab' | 'top';

const VariantContext = createContext<Variant>('side');

const groups: Record<Variant, string> = {
  side: 'gap-px',
  tab: 'flex-row border-t border-line bg-bg pb-safe',
  top: 'flex-row items-center gap-1',
};

// With a mouse, a side row is 32 px and a top item is 28 px, as dense as the
// rows of a desktop app. On a touch screen a side row is 44 px, and a top item
// draws 32 px with an invisible edge that brings its target to 44 px.
const items: Record<Variant, string> = {
  side: cn(
    'flex-row items-center gap-2.5 rounded-control px-2',
    Platform.select({ web: 'h-8 pointer-coarse:h-11', default: 'h-11' }),
    focusRing,
  ),
  tab: cn('h-12 flex-1 items-center justify-center gap-1 px-1', focusRingInset),
  top: cn(
    'relative flex-row items-center gap-1.5 rounded-control px-2',
    Platform.select({
      web: 'h-7 pointer-coarse:h-8 pointer-coarse:before:absolute pointer-coarse:before:-inset-1.5',
      default: 'h-11',
    }),
    focusRing,
  ),
};

/** The fill under the pointer and under a press. A tab dims when pressed, as a native tab does. */
const feedback: Record<Variant, string | undefined> = {
  side: cn('active:bg-press', Platform.select({ web: 'hover:bg-hover' })),
  tab: 'active:opacity-60',
  top: cn('active:bg-press', Platform.select({ web: 'hover:bg-hover' })),
};

/** The text and the icon follow the same tone, and turn `fg` under the pointer. */
const tones = (variant: Variant, selected: boolean) => {
  if (selected) {
    return 'text-fg';
  }
  return cn(
    variant === 'tab' ? 'text-fg-subtle' : 'text-fg-muted',
    Platform.select({ web: 'group-hover:text-fg' }),
  );
};

/**
 * The places of an app, as one group of links. Each child is a `NavItem`.
 * The name of the group comes from `aria-label`.
 */
export function Nav({
  variant = 'side',
  className,
  ...props
}: ComponentProps<typeof View> & { readonly variant?: Variant }) {
  return (
    <VariantContext.Provider value={variant}>
      <View role="navigation" className={cn(groups[variant], className)} {...props} />
    </VariantContext.Provider>
  );
}

/**
 * One place in a `Nav`. The current place has the `selected` fill and the
 * full text color, never a heavier weight, so its label does not move.
 * `count` is a short number at the far end, such as the number of new jobs.
 * A tab shows the icon over the label, and leaves the count to its name.
 *
 * Wrap it in the router's link with `asChild` to make it a link: the link
 * gives it the address and the press. `aria-current` names the current place.
 */
export function NavItem({
  label,
  icon,
  selected = false,
  count,
  className,
  onClick,
  onPress,
  ...props
}: Omit<ComponentProps<typeof Pressable>, 'children' | 'onPress'> &
  LinkableProps & {
    readonly label: string;
    readonly icon?: IconName;
    readonly selected?: boolean;
    readonly count?: string;
  }) {
  const variant = useContext(VariantContext);
  const tone = tones(variant, selected);
  return (
    <Pressable
      role={props.href ? 'link' : 'button'}
      aria-current={selected ? 'page' : undefined}
      className={cn(
        'group',
        items[variant],
        pressable,
        selected && variant !== 'tab' ? 'bg-selected' : feedback[variant],
        className,
      )}
      {...props}
      onPress={pressOf({ onClick, onPress })}
    >
      {icon ? (
        <Icon
          name={icon}
          size={variant === 'tab' ? 20 : 16}
          className={cn(
            tone,
            Platform.select({ web: 'transition-colors duration-(--speed-quick) ease-out' }),
          )}
        />
      ) : null}
      <Text
        variant={variant === 'tab' ? 'micro' : 'caption'}
        numberOfLines={1}
        className={cn('min-w-0 shrink font-medium', tone)}
      >
        {label}
      </Text>
      {count && variant !== 'tab' ? (
        <Text
          variant="caption"
          tone="subtle"
          className={cn('tabular-nums', variant === 'side' && 'ml-auto')}
        >
          {count}
        </Text>
      ) : null}
    </Pressable>
  );
}
