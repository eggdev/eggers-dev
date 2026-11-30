import { cn } from '@repo/design-system/ui/cn';
import { Text } from '@repo/design-system/ui/text';
import { useId } from 'react';
import { View } from 'react-native';

/*
 * The track and the thumb. The track is 40 by 24 px, with a 1 px edge and a
 * 2 px inner gap, so the 18 px thumb slides 16 px. Only the thumb's
 * `translate` and `scale` and the colors move, at the quick speed, which is
 * 0 under reduced motion. The focus ring sits on the track, the part the eye
 * reads as the control.
 */
const track = cn(
  'flex h-6 w-10 shrink-0 items-center rounded-pill border p-0.5',
  'transition-switch duration-(--speed-quick) ease-out',
  'group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-solid group-focus-visible:outline-focus',
);
/** The state that picks the colors of the track and the thumb. */
type State = 'on' | 'off' | 'disabled';

const trackColors: Record<State, string> = {
  off: 'border-line-strong bg-press group-hover:border-fg-subtle',
  on: 'border-accent bg-accent group-hover:border-accent-hover group-hover:bg-accent-hover',
  disabled: 'border-line bg-press',
};

const thumb = cn(
  'block size-4.5 rounded-pill transition-switch duration-(--speed-quick) ease-out',
  'group-active:scale-90',
);
const thumbColors: Record<State, string> = {
  off: 'bg-fg-muted',
  on: 'bg-on-accent',
  disabled: 'bg-fg-subtle group-active:scale-100',
};

function stateOf(checked: boolean, disabled: boolean): State {
  if (disabled) {
    return 'disabled';
  }
  return checked ? 'on' : 'off';
}

/**
 * A switch that turns one setting on or off, with its label beside it and an
 * optional `hint` under the label. It takes effect at once, so it needs no
 * Save button. On the web it is a `<button role="switch">`: Tab reaches it,
 * Space and Enter toggle it, and a click on the label toggles it too. The
 * button is at least 44 px high, so a finger hits it on a phone.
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
  const id = useId();
  const state = stateOf(checked, disabled);
  return (
    <View className={cn('flex-row items-start gap-4', className)}>
      <View className="min-w-0 flex-1 gap-1 pt-2.5">
        <label
          id={`${id}-label`}
          htmlFor={id}
          className={cn(
            'font-sans text-label font-medium text-fg-muted select-none',
            disabled ? 'cursor-not-allowed text-fg-subtle' : 'cursor-pointer',
          )}
        >
          {label}
        </label>
        {hint ? (
          <Text nativeID={`${id}-hint`} variant="caption" tone="muted" className="text-pretty">
            {hint}
          </Text>
        ) : null}
      </View>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-label`}
        aria-describedby={hint ? `${id}-hint` : undefined}
        disabled={disabled}
        onClick={() => onCheckedChange(!checked)}
        className={cn(
          'group flex min-h-11 min-w-11 shrink-0 items-center justify-end outline-none',
          disabled ? 'cursor-not-allowed' : 'cursor-pointer',
        )}
      >
        <span aria-hidden className={cn(track, trackColors[state])}>
          <span
            className={cn(thumb, checked ? 'translate-x-4' : 'translate-x-0', thumbColors[state])}
          />
        </span>
      </button>
    </View>
  );
}
