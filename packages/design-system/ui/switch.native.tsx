import { cn } from '@repo/design-system/ui/cn';
import { Text } from '@repo/design-system/ui/text';
import { Pressable, View } from 'react-native';

/*
 * The same track and thumb as the web file. A device draws its own focus and
 * has no hover. The thumb moves with no tween: the native style compile
 * reads no transition.
 */
const track = 'h-6 w-10 shrink-0 justify-center rounded-pill border p-0.5';
const thumb = 'size-4.5 rounded-pill';

/** The state that picks the colors of the track and the thumb. */
type State = 'on' | 'off' | 'disabled';

const trackColors: Record<State, string> = {
  off: 'border-line-strong bg-press',
  on: 'border-accent bg-accent',
  disabled: 'border-line bg-press',
};

const thumbColors: Record<State, string> = {
  off: 'bg-fg-muted',
  on: 'bg-on-accent',
  disabled: 'bg-fg-subtle',
};

function stateOf(checked: boolean, disabled: boolean): State {
  if (disabled) {
    return 'disabled';
  }
  return checked ? 'on' : 'off';
}

/**
 * A switch that turns one setting on or off, on a device. The whole row,
 * with its label, is one control with the `switch` role, so a tap on the
 * label toggles it and a screen reader says its state.
 */
export function Switch({
  label,
  hint,
  checked,
  onCheckedChange,
  disabled = false,
  className,
}: {
  readonly label: string;
  readonly hint?: string;
  readonly checked: boolean;
  readonly onCheckedChange: (checked: boolean) => void;
  readonly disabled?: boolean;
  readonly className?: string;
}) {
  const state = stateOf(checked, disabled);
  return (
    <Pressable
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-disabled={disabled || undefined}
      accessibilityHint={hint}
      disabled={disabled}
      onPress={() => onCheckedChange(!checked)}
      className={cn('min-h-11 flex-row items-center gap-4', className)}
    >
      <View className="min-w-0 flex-1 gap-1">
        <Text variant="label" tone={disabled ? 'subtle' : 'muted'}>
          {label}
        </Text>
        {hint ? (
          <Text variant="caption" tone="muted">
            {hint}
          </Text>
        ) : null}
      </View>
      <View className={cn(track, trackColors[state])}>
        <View
          className={cn(thumb, checked ? 'translate-x-4' : 'translate-x-0', thumbColors[state])}
        />
      </View>
    </Pressable>
  );
}
