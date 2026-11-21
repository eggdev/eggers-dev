import { BackLink, PanelBody, PanelHeader } from '@repo/design-system/ui/shell';
import { Link } from 'one';
import type { Href } from 'one';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useScrollMemory } from '@/lib/proposals/studio-shell/scroll-memory';

/**
 * One screen inside the panel on the web: the panel header, the body that
 * scrolls, and the footer. `back` names the screen under this one in its
 * stack. Its link replaces this screen, so it pops the stack after a push
 * and after a deep link alike. The native file uses the native header.
 */
export function PlaceScreen({
  title,
  back,
  action,
  bar,
  footer,
  scrollKey,
  contentClassName,
  stickToEnd = false,
  children,
}: {
  readonly title: string;
  readonly back?: { readonly label: string; readonly href: Href };
  readonly action?: ReactNode;
  /** A row under the header that stays in view, such as the stages of the jobs. */
  readonly bar?: ReactNode;
  readonly footer: ReactNode;
  readonly scrollKey: string;
  readonly contentClassName?: string;
  /** Keeps the end of the content in view as it grows, as a chat does. */
  readonly stickToEnd?: boolean;
  readonly children: ReactNode;
}) {
  const scroll = useScrollMemory(scrollKey);
  return (
    <View className="min-h-0 flex-1">
      <PanelHeader
        title={title}
        action={action}
        back={
          back ? (
            <Link href={back.href} replace asChild>
              <BackLink label={back.label} />
            </Link>
          ) : undefined
        }
      />
      {bar}
      <PanelBody
        {...scroll}
        onContentSizeChange={() => {
          if (stickToEnd) {
            scroll.ref.current?.scrollToEnd({ animated: false });
          } else {
            scroll.onContentSizeChange();
          }
        }}
        contentContainerClassName={contentClassName}
      >
        {children}
      </PanelBody>
      {footer}
    </View>
  );
}
