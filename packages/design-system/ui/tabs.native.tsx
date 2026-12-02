import { cn } from '@repo/design-system/ui/cn';
import { Text } from '@repo/design-system/ui/text';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

/** One tab: the value it stands for, its label, and the panel it shows. */
export type Tab = { readonly value: string; readonly label: string; readonly panel: ReactNode };

/**
 * The tabs on a device: the same row as the web file, each tab 44 px high
 * and sharing the width, over the panel of the selected one. The platform's
 * screen reader reads each one as a tab and says which one is selected. Each
 * panel stays mounted while hidden, so what the person typed in it stays.
 */
export function Tabs({
  label,
  value,
  onValueChange,
  tabs,
  className,
}: {
  readonly label: string;
  readonly value: string;
  readonly onValueChange: (value: string) => void;
  readonly tabs: ReadonlyArray<Tab>;
  readonly className?: string;
}) {
  return (
    <View className={cn('gap-6', className)}>
      <View role="tablist" aria-label={label} className="flex-row border-b border-line">
        {tabs.map((tab) => {
          const selected = tab.value === value;
          return (
            <Pressable
              key={tab.value}
              role="tab"
              aria-selected={selected}
              onPress={() => onValueChange(tab.value)}
              className={cn(
                '-mb-px h-11 flex-1 items-center justify-center border-b-2 px-4 active:bg-press',
                selected ? 'border-accent' : 'border-transparent',
              )}
            >
              <Text variant="label" tone={selected ? 'default' : 'muted'} className="font-medium">
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {tabs.map((tab) => (
        <View key={tab.value} className={tab.value === value ? undefined : 'hidden'}>
          {tab.panel}
        </View>
      ))}
    </View>
  );
}
