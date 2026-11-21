import { cn, focusRingInset, pressable, pressOf } from '@repo/design-system/ui/cn';
import type { LinkableProps } from '@repo/design-system/ui/cn';
import { Text } from '@repo/design-system/ui/text';
import type { ComponentProps } from 'react';
import { Platform, Pressable, View } from 'react-native';

type ViewProps = ComponentProps<typeof View>;

/**
 * Where a list sits. `card` is a group of rows on its own surface. `flush`
 * fills the width of a panel, with no edge or fill of its own, as the dense
 * lists of a desktop app do.
 */
type Variant = 'card' | 'flush';

const frames: Record<Variant, string> = {
  card: cn(
    'overflow-hidden rounded-surface border border-line bg-surface',
    Platform.select({ web: 'shadow-raised' }),
  ),
  flush: '',
};

/**
 * A group of rows, with a line between each two rows. Each child is a
 * `ListItem` or a `ListLink`. The name of the list comes from `aria-label`.
 */
export function List({
  variant = 'card',
  className,
  children,
  ...props
}: ViewProps & { readonly variant?: Variant }) {
  return (
    <View className={cn(frames[variant], className)}>
      {/* Each row has a line above it. This lifts the first line out of view. */}
      <View role="list" className={variant === 'card' ? '-mt-px' : undefined} {...props}>
        {children}
      </View>
    </View>
  );
}

/**
 * The row above a `List`: its title, and one action or a count at the far end.
 * Its inset is the inset of a row plus the line around the list, so the title
 * and the text of each row start on one line.
 */
export function ListHeader({ className, ...props }: ViewProps) {
  return (
    <View
      className={cn(
        'min-h-11 flex-row items-center justify-between gap-2 border-x border-transparent px-4',
        className,
      )}
      {...props}
    />
  );
}

/**
 * The label of a group of rows inside a flush list, such as a role above its
 * projects. It has the raised fill, and on the web it stays at the top of the
 * panel while its rows scroll under it.
 */
export function ListSection({ className, ...props }: ViewProps) {
  return (
    <View
      className={cn(
        'min-h-9 flex-row flex-wrap items-baseline gap-x-2 border-b border-line bg-surface-raised px-4 py-2 desktop:px-5',
        Platform.select({ web: 'sticky top-0 z-10' }),
        className,
      )}
      {...props}
    />
  );
}

/**
 * A line of text above or under a `List`, such as the line of an empty list
 * or an error. It starts on the line of the rows, as the header does.
 */
export function ListNote({ className, ...props }: ComponentProps<typeof Text>) {
  return (
    <Text
      variant="label"
      tone="muted"
      className={cn('border-x border-transparent px-4 font-normal', className)}
      {...props}
    />
  );
}

/** One row of a `List`: at least 44 px tall, with its parts in a line. */
export function ListItem({ className, ...props }: ViewProps) {
  return (
    <View
      role="listitem"
      className={cn('min-h-14 flex-row items-center gap-3 border-t border-line px-4', className)}
      {...props}
    />
  );
}

/**
 * A row that opens a screen. It is 40 px with a mouse and 44 px on a touch
 * screen, or taller when its text wraps. The whole row is the target. Wrap it
 * in the router's link with `asChild` to give it the address and the press.
 */
export function ListLink({
  className,
  onClick,
  onPress,
  ...props
}: Omit<ComponentProps<typeof Pressable>, 'onPress'> & LinkableProps) {
  return (
    <View role="listitem" className="border-t border-line first:border-t-0">
      <Pressable
        role="link"
        className={cn(
          'min-h-10 flex-row items-center gap-3 px-4 py-2 active:bg-press desktop:px-5',
          Platform.select({ web: 'pointer-coarse:min-h-11 hover:bg-hover' }),
          pressable,
          focusRingInset,
          className,
        )}
        {...props}
        onPress={pressOf({ onClick, onPress })}
      />
    </View>
  );
}
