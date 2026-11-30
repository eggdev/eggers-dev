import { cn } from '@repo/design-system/ui/cn';
import { Text } from '@repo/design-system/ui/text';
import { Pressable, ScrollView } from 'react-native';

/** One choice of a select: the value it stores, and the words it shows. */
export type SelectOption = { readonly value: string; readonly label: string };

/**
 * A choice of one value from a short fixed list, on a device: a row of
 * choices that scrolls sideways, with the chosen one filled. Each choice is
 * 44 px high. `id` and `aria-describedby` name nothing on a device, and a
 * device has one `size`.
 */
export function Select({
  value,
  options,
  onChange,
  invalid = false,
  disabled = false,
  className,
  'aria-label': ariaLabel,
}: {
  readonly id?: string;
  readonly value: string;
  readonly options: ReadonlyArray<SelectOption>;
  readonly onChange: (value: string) => void;
  readonly invalid?: boolean;
  readonly disabled?: boolean;
  readonly size?: 'default' | 'compact';
  readonly className?: string;
  readonly 'aria-label'?: string;
  readonly 'aria-describedby'?: string;
}) {
  return (
    <ScrollView
      horizontal
      role="radiogroup"
      aria-label={ariaLabel}
      showsHorizontalScrollIndicator={false}
      className={cn('grow-0', className)}
      contentContainerClassName="gap-1.5"
    >
      {options.map((option) => {
        const chosen = option.value === value;
        return (
          <Pressable
            key={option.value}
            role="radio"
            aria-checked={chosen}
            disabled={disabled}
            onPress={() => onChange(option.value)}
            className={cn(
              'h-11 justify-center rounded-control border px-3',
              chosen ? 'border-accent bg-selected' : 'border-line-strong bg-surface',
              invalid && 'border-danger',
            )}
          >
            <Text variant="label" className="font-normal">
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
