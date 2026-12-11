import { cn, focusRing } from '@repo/design-system/ui/cn';
import { Icon } from '@repo/design-system/ui/icon';
import { Text } from '@repo/design-system/ui/text';
import type { ComponentProps, ReactNode } from 'react';
import { Pressable, View } from 'react-native';

export type SortDirection = 'asc' | 'desc' | false;

export function TableFrame({
  className,
  children,
}: {
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <View
      className={cn('overflow-hidden rounded-surface border border-line bg-surface', className)}
    >
      {children}
    </View>
  );
}

export function Table({
  caption,
  className,
  children,
}: {
  readonly caption: string;
  readonly nested?: boolean;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <View role="table" aria-label={caption} className={cn('w-full', className)}>
      {children}
    </View>
  );
}

export function TableHeader({
  className,
  children,
}: {
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return <View className={cn('border-b border-line bg-table-head', className)}>{children}</View>;
}

export function TableBody({
  className,
  children,
}: {
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return <View className={className}>{children}</View>;
}

export function TableRow({
  selected = false,
  className,
  children,
}: {
  readonly selected?: boolean;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <View
      role="row"
      className={cn(
        'flex-row flex-wrap items-center gap-2 border-b border-line px-4 py-3 last:border-b-0',
        selected ? 'bg-selected' : undefined,
        className,
      )}
    >
      {children}
    </View>
  );
}

export function TableHead({
  sortDirection,
  onSort,
  className,
  children,
}: {
  readonly align?: 'left' | 'right';
  readonly sortDirection?: SortDirection;
  readonly onSort?: () => void;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  if (!onSort) {
    return (
      <View className={cn('px-4 py-2', className)}>
        <Text variant="caption" tone="muted" className="font-medium">
          {children}
        </Text>
      </View>
    );
  }
  return (
    <Pressable
      role="button"
      onPress={onSort}
      className={cn(
        'min-h-11 flex-row items-center gap-1 rounded-control px-2',
        focusRing,
        className,
      )}
    >
      <Text variant="caption" tone={sortDirection ? 'default' : 'muted'} className="font-medium">
        {children}
      </Text>
      <Icon name={sortDirection === 'asc' ? 'arrow-up' : 'arrow-down'} className="text-fg-muted" />
    </Pressable>
  );
}

export function TableCell({
  className,
  children,
}: {
  readonly align?: 'left' | 'right';
  readonly colSpan?: number;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return <View className={cn('min-w-0', className)}>{children}</View>;
}

export function TableExpandedRow({
  className,
  children,
}: {
  readonly colSpan: number;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <View className={cn('border-b border-line bg-bg p-3 last:border-b-0', className)}>
      {children}
    </View>
  );
}

export function TableFooter({
  className,
  children,
  ...props
}: ComponentProps<typeof View> & {
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <View
      className={cn(
        'flex-row flex-wrap items-center justify-between gap-3 border-t border-line bg-surface px-4 py-3',
        className,
      )}
      {...props}
    >
      {children}
    </View>
  );
}
