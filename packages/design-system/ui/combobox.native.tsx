import { cn } from '@repo/design-system/ui/cn';
import { Text } from '@repo/design-system/ui/text';
import { TextField } from '@repo/design-system/ui/text-field';
import type { ComponentProps } from 'react';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

/** One choice of a combobox: its value, the words it shows, and a quiet detail after them. */
export type ComboboxOption = {
  readonly value: string;
  readonly label: string;
  readonly detail?: string;
};

type FieldProps = Omit<
  ComponentProps<typeof TextField>,
  | 'value'
  | 'onChangeText'
  | 'onSubmit'
  | 'onKeyPress'
  | 'onFocus'
  | 'onBlur'
  | 'multiline'
  | 'variant'
>;

/**
 * The combobox on a device: the field, and while it has the focus, its
 * choices as a short list under it that scrolls past five rows, so it never
 * takes the screen. A tap picks a choice and keeps the keyboard open. The
 * return key picks the first choice, or calls `onSubmit` when there is none.
 */
export function Combobox({
  value,
  onChangeText,
  options,
  onChoose,
  onSubmit,
  ...field
}: FieldProps & {
  readonly value: string;
  readonly onChangeText: (text: string) => void;
  readonly options: ReadonlyArray<ComboboxOption>;
  readonly onChoose: (option: ComboboxOption) => void;
  readonly onSubmit?: () => void;
}) {
  const [focused, setFocused] = useState(false);
  const open = focused && options.length > 0;
  return (
    <View className="gap-1">
      <TextField
        {...field}
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onSubmit={() => {
          const first = options[0];
          if (first) {
            onChoose(first);
          } else {
            onSubmit?.();
          }
        }}
      />
      {open ? (
        <ScrollView
          className="max-h-56 rounded-surface border border-line bg-surface"
          keyboardShouldPersistTaps="handled"
          nestedScrollEnabled
        >
          {options.map((option, index) => (
            <Pressable
              key={option.value}
              role="button"
              aria-label={option.label}
              onPress={() => onChoose(option)}
              className={cn(
                'min-h-11 flex-row items-center gap-3 px-3 active:bg-press',
                index > 0 && 'border-t border-line',
              )}
            >
              <Text variant="label" numberOfLines={1} className="min-w-0 flex-1 font-medium">
                {option.label}
              </Text>
              {option.detail ? (
                <Text variant="caption" tone="subtle">
                  {option.detail}
                </Text>
              ) : null}
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}
