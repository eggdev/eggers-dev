import { cn } from '@repo/design-system/ui/cn';
import { Text } from '@repo/design-system/ui/text';
import type { ReactNode } from 'react';
import { View } from 'react-native';

export type BadgeVariant = 'outline' | 'neutral' | 'info' | 'success' | 'warning' | 'error';
export type BadgeSize = 'sm' | 'default';

const shapes: Record<BadgeSize, string> = {
  sm: 'h-5 gap-1 px-1.5',
  default: 'h-6 gap-1.5 px-2.5',
};

const fills: Record<BadgeVariant, string> = {
  outline: 'border border-line bg-transparent',
  neutral: 'border border-line bg-press',
  info: 'bg-info-tint',
  success: 'bg-success-tint',
  warning: 'bg-warning-tint',
  error: 'bg-error-tint',
};

const ink: Record<BadgeVariant, string> = {
  outline: 'text-fg-muted',
  neutral: 'text-fg',
  info: 'text-info-fg',
  success: 'text-success-fg',
  warning: 'text-warning-fg',
  error: 'text-error-fg',
};

const dots: Record<BadgeVariant, string> = {
  outline: 'bg-fg-muted',
  neutral: 'bg-fg',
  info: 'bg-info-fg',
  success: 'bg-success-fg',
  warning: 'bg-warning-fg',
  error: 'bg-error-fg',
};

/**
 * Compact status or category pill adapted from the Clutch design system.
 * Uses opaque WCAG-AA tint pairs across light and dark schemes so the accent
 * role stays reserved for primary controls and keyboard focus.
 */
export function Badge({
  variant = 'outline',
  size = 'default',
  dot = false,
  className,
  children,
}: {
  readonly variant?: BadgeVariant;
  readonly size?: BadgeSize;
  readonly dot?: boolean;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <View
      className={cn(
        'shrink-0 flex-row items-center justify-center rounded-pill',
        shapes[size],
        fills[variant],
        className,
      )}
    >
      {dot ? (
        <View aria-hidden className={cn('size-1.5 shrink-0 rounded-pill', dots[variant])} />
      ) : null}
      {typeof children === 'string' || typeof children === 'number' ? (
        <Text
          variant={size === 'sm' ? 'micro' : 'caption'}
          numberOfLines={1}
          className={cn('font-medium tabular-nums', ink[variant])}
        >
          {children}
        </Text>
      ) : (
        children
      )}
    </View>
  );
}
