import { cn, focusRing, pressable, pressOf } from '@repo/design-system/ui/cn';
import type { LinkableProps } from '@repo/design-system/ui/cn';
import { Icon } from '@repo/design-system/ui/icon';
import type { IconName } from '@repo/design-system/ui/icon';
import { Text } from '@repo/design-system/ui/text';
import type { ComponentProps, ReactNode, Ref } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';

/*
 * The app shell on the web. On a desktop the sidebar sits on the canvas, and
 * the content is one rounded panel, inset 8 px from the top, right and bottom
 * of the window. On a phone the panel fills the screen and a tab bar sits
 * under it. Only breakpoint classes switch the two, so the first paint is
 * right at each width. A native app uses the tabs and stacks of its platform
 * instead, so it renders the panel parts without the frame.
 */

type ViewProps = ComponentProps<typeof View>;

/** The window: the canvas, with the sidebar, the panel and the tab bar as children. */
export function Shell({ className, ...props }: ViewProps) {
  return <View className={cn('h-dvh flex-col bg-bg desktop:flex-row', className)} {...props} />;
}

/**
 * The column at the left of a desktop window. It has no fill or edge of its
 * own. It is the banner landmark: it holds the owner and the places.
 */
export function Sidebar({ className, ...props }: ViewProps) {
  return (
    <View
      role="banner"
      className={cn('hidden w-60 shrink-0 flex-col gap-3 p-2 desktop:flex', className)}
      {...props}
    />
  );
}

/** The owner at the top of the sidebar: initials and name. It is not a control. */
export function SidebarOwner({ name }: { readonly name: string }) {
  const initials = name
    .split(/\s+/u)
    .map((word) => word.charAt(0))
    .join('')
    .slice(0, 2);
  return (
    <View className="h-11 flex-row items-center gap-2 px-2">
      <View
        aria-hidden
        className="size-5 items-center justify-center rounded-control border border-line bg-surface-raised"
      >
        <Text variant="micro" className="font-semibold">
          {initials}
        </Text>
      </View>
      <Text variant="caption" numberOfLines={1} className="min-w-0 shrink font-medium">
        {name}
      </Text>
    </View>
  );
}

/**
 * A quiet link at the foot of the sidebar, such as the way to the public
 * page. Wrap it in the router's link with `asChild`.
 */
export function SidebarLink({
  label,
  icon,
  className,
  onClick,
  onPress,
  ...props
}: Omit<ComponentProps<typeof Pressable>, 'children' | 'onPress'> &
  LinkableProps & {
    readonly label: string;
    readonly icon: IconName;
  }) {
  return (
    <Pressable
      role="link"
      className={cn(
        'group h-8 flex-row items-center gap-2.5 rounded-control px-2 active:bg-press',
        Platform.select({ web: 'pointer-coarse:h-11 hover:bg-hover' }),
        pressable,
        focusRing,
        className,
      )}
      {...props}
      onPress={pressOf({ onClick, onPress })}
    >
      <Icon
        name={icon}
        className={cn('text-fg-subtle', Platform.select({ web: 'group-hover:text-fg' }))}
      />
      <Text
        variant="caption"
        tone="subtle"
        numberOfLines={1}
        className={cn(
          'min-w-0 shrink font-medium',
          Platform.select({ web: 'group-hover:text-fg' }),
        )}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/**
 * The content panel. It never scrolls as a whole: its header and footer stay,
 * and a `PanelBody` scrolls between them. It is the main landmark.
 */
export function Panel({ className, ...props }: ViewProps) {
  return (
    <View
      role="main"
      className={cn(
        'min-h-0 min-w-0 flex-1 overflow-hidden bg-surface pt-safe',
        'desktop:my-2 desktop:mr-2 desktop:rounded-surface desktop:border desktop:border-line desktop:pt-0',
        className,
      )}
      {...props}
    />
  );
}

/**
 * The bar at the top of the panel: 44 px, the title of the screen, and at
 * most one action at the right. A pushed screen passes `back`, a
 * `BackLink`, so the bar reads as a trail, such as "Jobs / Staff engineer".
 */
export function PanelHeader({
  title,
  back,
  action,
}: {
  readonly title: string;
  readonly back?: ReactNode;
  readonly action?: ReactNode;
}) {
  return (
    <View className="h-11 shrink-0 flex-row items-center gap-1.5 border-b border-line pr-3 pl-4 desktop:pl-5">
      {back ? (
        <>
          {back}
          <Text aria-hidden variant="caption" tone="subtle" className="hidden desktop:flex">
            /
          </Text>
        </>
      ) : null}
      <Text
        role="heading"
        aria-level={1}
        variant="caption"
        numberOfLines={1}
        className="min-w-0 flex-1 font-medium"
      >
        {title}
      </Text>
      {action ? <View className="shrink-0 flex-row items-center">{action}</View> : null}
    </View>
  );
}

/**
 * The way back to the screen under this one, in the trail of a
 * `PanelHeader`. On a phone it shows a chevron, as a native back button
 * does. Wrap it in the router's link with `asChild`.
 */
export function BackLink({
  label,
  className,
  onClick,
  onPress,
  ...props
}: Omit<ComponentProps<typeof Pressable>, 'children' | 'onPress'> &
  LinkableProps & {
    readonly label: string;
  }) {
  return (
    <Pressable
      role="link"
      className={cn(
        'group -ml-2 h-9 max-w-40 min-w-0 flex-row items-center gap-0.5 rounded-control px-1.5 active:bg-press desktop:max-w-80',
        Platform.select({ web: 'pointer-coarse:h-11 hover:bg-hover' }),
        pressable,
        focusRing,
        className,
      )}
      {...props}
      onPress={pressOf({ onClick, onPress })}
    >
      <Icon
        name="chevron-left"
        className={cn(
          'text-fg-muted desktop:hidden',
          Platform.select({ web: 'group-hover:text-fg' }),
        )}
      />
      <Text
        variant="caption"
        tone="muted"
        numberOfLines={1}
        className={cn(
          'min-w-0 shrink font-medium',
          Platform.select({ web: 'group-hover:text-fg' }),
        )}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** The part of the panel that scrolls. It does not pass its scroll to the page. */
export function PanelBody({
  className,
  ...props
}: ComponentProps<typeof ScrollView> & { readonly ref?: Ref<ScrollView> }) {
  return (
    <ScrollView
      className={cn('flex-1', Platform.select({ web: 'overscroll-contain' }), className)}
      keyboardShouldPersistTaps="handled"
      {...props}
    />
  );
}

/** The foot of the panel, which holds the chat input. It stays in view. */
export function PanelFooter({ className, ...props }: ViewProps) {
  return (
    <View
      className={cn('shrink-0 gap-2 px-3 pt-2 pb-3 desktop:px-4 desktop:pb-4', className)}
      {...props}
    />
  );
}
