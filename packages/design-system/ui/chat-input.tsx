import { Button } from '@repo/design-system/ui/button';
import { cn } from '@repo/design-system/ui/cn';
import { Icon } from '@repo/design-system/ui/icon';
import type { ComponentProps } from 'react';
import { useState } from 'react';
import { Platform, TextInput, View } from 'react-native';

type InputProps = Omit<
  ComponentProps<typeof TextInput>,
  'aria-label' | 'onSubmitEditing' | 'className'
>;

/**
 * Where the input sits. `default` is the input of a chat screen, with a
 * primary "Send" button. `compact` is one quiet line at the foot of another
 * screen, with a small send button that names its action to a screen reader.
 */
type Size = 'default' | 'compact';

const frames: Record<Size, string> = {
  default: 'gap-2 py-1 pr-1 pl-3',
  compact: 'gap-1 py-0.5 pr-0.5 pl-3',
};

const fields: Record<Size, string> = {
  default: 'h-11',
  compact: Platform.select({ web: 'h-9 pointer-coarse:h-11', default: 'h-11' }),
};

/**
 * The line where a person writes to a chat, with its send button. `label` is
 * the accessible name of the field. Enter sends, as the button does, and the
 * button waits until the line holds text. The text is 16 px, so iOS Safari
 * does not zoom when the field takes the focus. A `disabled` input is read
 * only, its send button stays disabled, and its frame takes the raised fill.
 * The screen says why next to it.
 */
export function ChatInput({
  label,
  size = 'default',
  value,
  onSend,
  disabled = false,
  className,
  onFocus,
  onBlur,
  ...props
}: InputProps & {
  readonly label: string;
  readonly size?: Size;
  readonly onSend: () => void;
  readonly disabled?: boolean;
  readonly className?: string;
}) {
  const [focused, setFocused] = useState(false);
  const empty = disabled || !value?.trim();
  return (
    <View
      className={cn(
        'flex-row items-center rounded-surface border',
        disabled ? 'border-line bg-surface-raised' : 'border-line-strong bg-surface',
        frames[size],
        Platform.select({ web: 'transition-field duration-(--speed-quick) ease-out' }),
        focused &&
          cn(
            'border-focus',
            Platform.select({ web: 'outline-2 outline-offset-2 outline-solid outline-focus' }),
          ),
        className,
      )}
    >
      <TextInput
        aria-label={label}
        value={value}
        submitBehavior="submit"
        returnKeyType="send"
        onSubmitEditing={onSend}
        onFocus={(event) => {
          setFocused(true);
          onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          onBlur?.(event);
        }}
        {...props}
        editable={!disabled}
        aria-disabled={disabled}
        className={cn(
          'min-w-0 flex-1 font-sans text-body text-fg placeholder:text-fg-subtle',
          fields[size],
          Platform.select({ web: cn('outline-none', disabled && 'cursor-not-allowed') }),
        )}
      />
      {size === 'default' ? (
        <Button variant="primary" size="small" disabled={empty} onPress={onSend}>
          Send
        </Button>
      ) : (
        <Button
          size="icon"
          aria-label="Send message"
          disabled={empty}
          className="border-transparent bg-transparent"
          onPress={onSend}
        >
          <Icon name="arrow-up" className="text-fg-muted" />
        </Button>
      )}
    </View>
  );
}
