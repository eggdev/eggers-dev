import { Icon } from '@repo/design-system/ui/icon';
import { Text } from '@repo/design-system/ui/text';
import type { ReactNode } from 'react';
import { View } from 'react-native';

/** The column of a detail screen: a readable line length, centered in the panel. */
export const detailColumn = 'mx-auto w-full max-w-xl gap-8 px-4 py-6 desktop:px-0 desktop:py-10';

/** The "Private" mark: kept off the public page and out of the public chat. */
export function PrivateMark() {
  return (
    <View className="shrink-0 flex-row items-center gap-1">
      <Icon name="lock" className="text-fg-subtle" />
      <Text variant="caption" tone="subtle">
        Private
      </Text>
    </View>
  );
}

/** The heading of a part of a detail screen, such as "Strengths". */
export function SectionTitle({ children }: { readonly children: string }) {
  return (
    <Text role="heading" aria-level={2} variant="caption" tone="muted" className="font-medium">
      {children}
    </Text>
  );
}

/** An empty or missing state: what is true, why, and what to do next. */
export function EmptyState({
  title,
  body,
  action,
}: {
  readonly title: string;
  readonly body: string;
  readonly action?: ReactNode;
}) {
  return (
    <View className="items-center gap-2 px-6 py-16">
      <Text variant="label" className="text-center text-balance">
        {title}
      </Text>
      <Text variant="caption" tone="muted" className="max-w-sm text-center text-pretty">
        {body}
      </Text>
      {action ? <View className="pt-2">{action}</View> : null}
    </View>
  );
}
