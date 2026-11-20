import { Button } from '@repo/design-system/ui/button';
import { cn } from '@repo/design-system/ui/cn';
import type { ComponentProps } from 'react';
import { useState } from 'react';
import { Platform, TextInput, View } from 'react-native';

type InputProps = Omit<
  ComponentProps<typeof TextInput>,
  'aria-label' | 'onSubmitEditing' | 'className'
>;

/**
 * The line where a person writes to a chat, with its send button. `label` is
 * the accessible name of the field. Enter sends, as the button does. The text
 * is 16 px, so iOS Safari does not zoom when it takes the focus.
 */
export function ChatInput({
  label,
  onSend,
  className,
  onFocus,
  onBlur,
  ...props
}: InputProps & {
  readonly label: string;
  readonly onSend: () => void;
  readonly className?: string;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <View
      className={cn(
        'flex-row items-center gap-2 rounded-surface border border-line-strong bg-surface py-1 pr-1 pl-3',
        Platform.select({ web: 'transition-field duration-(--speed-quick) ease-out' }),
        focused && cn('border-focus', Platform.select({ web: 'shadow-focus' })),
        className,
      )}
    >
      <TextInput
        aria-label={label}
        className={cn(
          'h-11 min-w-0 flex-1 font-sans text-body text-fg placeholder:text-fg-muted',
          Platform.select({ web: 'outline-none' }),
        )}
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
      />
      <Button variant="primary" size="small" onPress={onSend}>
        Send
      </Button>
    </View>
  );
}
