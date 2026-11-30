import { useRef } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollView } from 'react-native';

/**
 * The scroll offset of each screen, by key, for the life of the page. The
 * browser's Back button builds the screen under it again, and the panel
 * scrolls inside itself, so the browser cannot restore the offset. A
 * screen reads its offset back when its content first lays out.
 */
const offsets = new Map<string, number>();

/** The props that make a `PanelBody` keep its offset under `key`. */
export function useScrollMemory(key: string) {
  const ref = useRef<ScrollView>(null);
  const restored = useRef(false);
  return {
    ref,
    scrollEventThrottle: 100,
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      // A panel that React hides while a route loads reports 0 with no height. That is not the owner's offset.
      if (event.nativeEvent.layoutMeasurement.height > 0) {
        offsets.set(key, event.nativeEvent.contentOffset.y);
      }
    },
    onContentSizeChange: () => {
      if (restored.current) {
        return;
      }
      restored.current = true;
      const y = offsets.get(key);
      if (y) {
        ref.current?.scrollTo({ y, animated: false });
      }
    },
  };
}
