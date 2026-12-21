import type { PlaceScreenProps } from '@features/studio/components/studio-router';
import { BackLink, PanelBody, PanelHeader } from '@repo/design-system/ui/shell';
import { Link } from 'one';
import { View } from 'react-native';

import { useScrollMemory } from '@/lib/studio/scroll-memory';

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
  scrollable = true,
  children,
}: PlaceScreenProps) {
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
      {scrollable ? (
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
      ) : (
        <View className="min-h-0 flex-1">{children}</View>
      )}
      {footer}
    </View>
  );
}
