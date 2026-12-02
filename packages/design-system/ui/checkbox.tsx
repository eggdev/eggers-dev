import { cn, focusRing, pressable } from '@repo/design-system/ui/cn';
import { Icon } from '@repo/design-system/ui/icon';
import { Text } from '@repo/design-system/ui/text';
import { Platform, Pressable, View } from 'react-native';

/*
 * The box is 20 px with a 1 px edge, in the control radius. A ticked box
 * takes the accent with the check in `on-accent`. A disabled box takes the
 * flat fill of a disabled field.
 */
const box = 'mt-0.5 size-5 shrink-0 items-center justify-center rounded-control border';

/**
 * A checkbox that picks one item of a list, with its label beside it. A tap
 * anywhere on the row toggles it, and Space toggles it from the keyboard.
 * The row is at least 44 px high, so a finger hits it on a phone. `emphasis`
 * sets the label in the label style, for the head of a group, such as a
 * project over its facts. Unlike a `Switch`, a checkbox changes nothing by
 * itself: a button of its form acts on what is ticked.
 */
export function Checkbox({
  label,
  checked,
  onCheckedChange,
  disabled = false,
  emphasis = false,
  className,
}: {
  readonly label: string;
  readonly checked: boolean;
  readonly onCheckedChange: (checked: boolean) => void;
  readonly disabled?: boolean;
  readonly emphasis?: boolean;
  readonly className?: string;
}) {
  return (
    <Pressable
      role="checkbox"
      aria-checked={checked}
      aria-disabled={disabled}
      aria-label={label}
      disabled={disabled}
      onPress={() => onCheckedChange(!checked)}
      className={cn(
        'min-h-11 flex-row items-start gap-3 rounded-control py-2.5',
        disabled ? Platform.select({ web: 'cursor-not-allowed' }) : pressable,
        focusRing,
        className,
      )}
    >
      <View
        aria-hidden
        className={cn(
          box,
          checked ? 'border-accent bg-accent' : 'border-line-strong bg-surface',
          disabled && (checked ? 'border-line-strong bg-fg-subtle' : 'border-line bg-press'),
        )}
      >
        {checked ? <Icon name="check" className="text-on-accent" /> : null}
      </View>
      <Text
        variant={emphasis ? 'label' : 'caption'}
        tone={disabled ? 'muted' : 'default'}
        className={cn('min-w-0 flex-1 text-pretty', emphasis && 'font-semibold')}
      >
        {label}
      </Text>
    </Pressable>
  );
}
