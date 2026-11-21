import { cn } from '@repo/design-system/ui/cn';
import { Text } from '@repo/design-system/ui/text';
import type { ComponentProps, ReactNode } from 'react';
import { View } from 'react-native';

/**
 * Who speaks. `you` is the person who uses the app. `app` is the reply of the
 * app. `question` is a question that the app asks, which waits for an answer.
 */
type From = 'you' | 'app' | 'question';

const frames: Record<From, string> = {
  you: 'max-w-sm self-end rounded-surface border border-line bg-surface-raised px-3 py-2',
  app: 'max-w-xl self-start gap-1',
  question: 'max-w-xl self-start gap-2 rounded-surface border border-line bg-surface p-3',
};

/**
 * One message in a chat. `name` is the line above the text, such as the name
 * of the app or "Question for you". A string child takes the body style.
 * Other children, such as buttons that answer a question, follow the text.
 */
export function ChatMessage({
  from,
  name,
  children,
  className,
  ...props
}: Omit<ComponentProps<typeof View>, 'children'> & {
  readonly from: From;
  readonly name?: string;
  readonly children: ReactNode;
}) {
  return (
    <View role="article" className={cn(frames[from], className)} {...props}>
      {name ? (
        <Text variant="caption" tone="subtle" className="font-medium">
          {name}
        </Text>
      ) : null}
      {typeof children === 'string' ? (
        <Text variant="label" className="font-normal">
          {children}
        </Text>
      ) : (
        children
      )}
    </View>
  );
}
