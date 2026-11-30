import { Button } from '@repo/design-system/ui/button';
import { cn } from '@repo/design-system/ui/cn';
import { Icon } from '@repo/design-system/ui/icon';
import { Text } from '@repo/design-system/ui/text';
import { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';

/** Moves the focus to a control when it mounts. One function, so it runs once for each mount. */
const focusOnMount = (node: View | null) => node?.focus();

/**
 * A destructive action that asks once, in place. At rest it is a quiet
 * button, with a label or with the trash icon alone. A press turns it into
 * the question, which names what goes, with "Delete" and "Keep" beside it.
 * The focus moves to "Keep", so a second Enter never deletes by accident.
 * "Keep" puts the button back and returns the focus to it. No modal covers
 * the screen, and the accent color is never used.
 */
export function InlineConfirm({
  label,
  question,
  confirmLabel = 'Delete',
  onConfirm,
  iconOnly = false,
  className,
  askingClassName,
}: {
  /** The words of the button at rest, such as "Delete project". An icon button reads them as its name. */
  readonly label: string;
  /** The question, which names what goes, such as "Delete this project and its 5 facts?" */
  readonly question: string;
  readonly confirmLabel?: string;
  readonly onConfirm: () => void;
  readonly iconOnly?: boolean;
  readonly className?: string;
  /** The classes of the question while it asks, such as a full row of its own. */
  readonly askingClassName?: string;
}) {
  const [asking, setAsking] = useState(false);
  const returning = useRef(false);
  // The button takes the focus back when it mounts after "Keep", and not at the first render.
  const trigger = useCallback((node: View | null) => {
    if (node && returning.current) {
      returning.current = false;
      node.focus();
    }
  }, []);
  const stop = () => {
    returning.current = true;
    setAsking(false);
  };
  if (!asking) {
    return (
      <Button
        ref={trigger}
        size={iconOnly ? 'icon' : 'small'}
        aria-label={iconOnly ? label : undefined}
        className={className}
        onPress={() => setAsking(true)}
      >
        {iconOnly ? (
          <Icon name="trash" className="text-fg-muted" />
        ) : (
          <>
            <Icon name="trash" className="text-fg-muted" />
            <Text variant="label" className="ml-1.5 font-medium">
              {label}
            </Text>
          </>
        )}
      </Button>
    );
  }
  return (
    <View
      role="group"
      aria-label={question}
      className={cn('flex-row flex-wrap items-center gap-x-3 gap-y-2', className, askingClassName)}
    >
      <Text variant="label" className="font-normal text-pretty">
        {question}
      </Text>
      <View className="flex-row items-center gap-2">
        <Button variant="danger" size="small" onPress={onConfirm}>
          {confirmLabel}
        </Button>
        <Button ref={focusOnMount} size="small" onPress={stop}>
          Keep
        </Button>
      </View>
    </View>
  );
}
