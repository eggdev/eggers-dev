import type { PlaceScreenProps } from '@features/studio/components/studio-router';
import { Stack } from 'one';
import { useRef } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';

/**
 * One screen of the studio shell on a device. The native stack header shows
 * the title, its back button, and the action at its right, so the screen
 * draws no header of its own. The footer stays above the keyboard.
 */
export function PlaceScreen({
  title,
  action,
  bar,
  footer,
  contentClassName,
  stickToEnd = false,
  scrollable = true,
  children,
}: PlaceScreenProps) {
  const scroll = useRef<ScrollView>(null);
  return (
    <KeyboardAvoidingView behavior="padding" className="flex-1 bg-surface">
      <Stack.Screen options={{ title, headerRight: action ? () => action : undefined }} />
      {bar}
      {scrollable ? (
        <ScrollView
          className="flex-1"
          contentContainerClassName={contentClassName}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          ref={scroll}
          onContentSizeChange={() => {
            if (stickToEnd) {
              scroll.current?.scrollToEnd({ animated: false });
            }
          }}
        >
          {children}
        </ScrollView>
      ) : (
        <View className="flex-1">{children}</View>
      )}
      <View>{footer}</View>
    </KeyboardAvoidingView>
  );
}
