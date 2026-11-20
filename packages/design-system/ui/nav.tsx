import { cn } from '@repo/design-system/ui/cn';
import { Text } from '@repo/design-system/ui/text';
import type { ComponentProps } from 'react';
import { createContext, useContext } from 'react';
import { Platform, Pressable, View } from 'react-native';

/**
 * Where a `Nav` sits: `side` is a column beside the content, `tab` is a bar
 * across the foot of a phone screen, and `top` is a row in a bar at the top.
 */
type Variant = 'side' | 'tab' | 'top';

const VariantContext = createContext<Variant>('side');

const groups: Record<Variant, string> = {
  side: 'gap-0.5',
  tab: 'flex-row border-t border-line bg-surface pb-safe',
  top: 'flex-row items-center gap-0.5',
};

const focus = Platform.select({
  web: 'select-none outline-none transition-control duration-(--speed-quick) ease-out focus-visible:shadow-focus',
});

// Each item is 44 px tall on a touch screen. With a mouse, the side and top
// items are 32 px, as dense as the rows of a desktop app.
const compact = Platform.select({ web: 'h-8 pointer-coarse:h-11', default: 'h-11' });

const items: Record<Variant, string> = {
  side: cn('flex-row items-center gap-2 rounded-control px-2', compact),
  tab: 'h-14 grow items-center justify-center px-2',
  top: cn('flex-row items-center gap-2 rounded-control px-2.5', compact),
};

/** The fill under the pointer. The tab bar marks its item by the text only. */
const hovers: Record<Variant, string | undefined> = {
  side: Platform.select({ web: 'hover:bg-hover' }),
  tab: undefined,
  top: Platform.select({ web: 'hover:bg-hover' }),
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
 * One place in a `Nav`. The chosen place has a fill and the full text color,
 * never a line at its edge. `count` is a short note at the far end, such as
 * the number of new jobs.
 *
 * It is a button, so Enter and Space press it on the web, and `aria-current`
 * names the chosen place.
 */
export function NavItem({
  label,
  selected = false,
  count,
  className,
  ...props
}: Omit<ComponentProps<typeof Pressable>, 'children'> & {
  readonly label: string;
  readonly selected?: boolean;
  readonly count?: string;
}) {
  const variant = useContext(VariantContext);
  return (
    <Pressable
      role="button"
      aria-current={selected ? 'page' : undefined}
      className={cn(
        items[variant],
        focus,
        selected ? variant !== 'tab' && 'bg-selected' : hovers[variant],
        !selected && 'active:bg-press',
        className,
      )}
      {...props}
    >
      <Text
        variant={variant === 'tab' ? 'caption' : 'label'}
        numberOfLines={1}
        className={cn(
          'min-w-0 shrink',
          selected ? 'font-semibold text-fg' : 'font-medium text-fg-muted',
        )}
      >
        {label}
      </Text>
      {count && variant !== 'tab' ? (
        <Text variant="caption" tone="subtle" className="ml-auto">
          {count}
        </Text>
      ) : null}
    </Pressable>
  );
}
