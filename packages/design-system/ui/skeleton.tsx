import { cn } from '@repo/design-system/ui/cn';
import type { ComponentProps } from 'react';
import { View } from 'react-native';

/**
 * Static placeholder block adapted from the Clutch design system for async
 * rows and panels before content settles.
 */
export function Skeleton({
  round = false,
  className,
  ...props
}: ComponentProps<typeof View> & { readonly round?: boolean }) {
  return (
    <View
      aria-hidden
      className={cn('bg-hover', round ? 'rounded-pill' : 'rounded-control', className)}
      {...props}
    />
  );
}
