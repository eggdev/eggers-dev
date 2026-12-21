import { JobListRow } from '@features/studio/components/job-parts';
import {
  computeWindow,
  defaultRowEstimate,
  inlineListLimit,
} from '@features/studio/components/virtual-window';
import type { VirtualWindow } from '@features/studio/components/virtual-window';
import { List } from '@repo/design-system/ui/list';
import { PanelBody } from '@repo/design-system/ui/shell';
import type { Fit, Job } from '@repo/jobs/contract/jobs';
import type { ReactElement } from 'react';
import { useCallback, useMemo, useRef, useState } from 'react';
import type {
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollView,
  View,
} from 'react-native';

/** Scroll offsets remembered per view key so Back returns to the same row. */
const scrollOffsets = new Map<string, number>();

/** Row heights measured on this device, keyed by layout bucket and job ID. */
const heightCache = new Map<string, number>();

const desktopWidth = 1024;
const defaultViewport = 800;

function estimateForWidth(width: number): number {
  return width > 0 && width < desktopWidth ? defaultRowEstimate.mobile : defaultRowEstimate.desktop;
}

function cacheKeyOf(id: string, bucket: 'd' | 'm'): string {
  return `${bucket}:${id}`;
}

function readCachedHeights(
  ids: ReadonlyArray<string>,
  bucket: 'd' | 'm',
  _version: number,
): Map<string, number> {
  const result = new Map<string, number>();
  for (const id of ids) {
    const measured = heightCache.get(cacheKeyOf(id, bucket));
    if (measured !== undefined) {
      result.set(id, measured);
    }
  }
  return result;
}

/**
 * Scrollable Jobs list that mounts only the visible row slice (plus overscan)
 * once a list exceeds `inlineListLimit`. Uses padding directly on `role="list"`
 * so every child stays a `role="listitem"` with zero wrapper elements and zero
 * Axe violations, and measures actual wrapped heights via `ResizeObserver`.
 */
export function VirtualJobsList({
  scrollKey,
  header,
  empty,
  ariaLabel,
  jobs,
  fits,
  now,
}: {
  readonly scrollKey: string;
  readonly header: ReactElement | null;
  readonly empty: ReactElement | null;
  readonly ariaLabel: string;
  readonly jobs: ReadonlyArray<Job>;
  readonly fits: ReadonlyMap<string, Fit>;
  readonly now: number;
}) {
  const scrollRef = useRef<ScrollView>(null);
  const restoredForKey = useRef<string | null>(null);
  const sliceRef = useRef<{ ids: ReadonlyArray<string>; start: number; bucket: 'd' | 'm' }>({
    ids: [],
    start: 0,
    bucket: 'd',
  });

  const shouldVirtualize = jobs.length > inlineListLimit;
  const ids = useMemo(() => jobs.map((job) => job.id), [jobs]);

  const [metrics, setMetrics] = useState<{
    scrollTop: number;
    viewportHeight: number;
    listOffsetTop: number;
    width: number;
    version: number;
  }>(() => ({
    scrollTop: scrollOffsets.get(scrollKey) ?? 0,
    viewportHeight: defaultViewport,
    listOffsetTop: 0,
    width: desktopWidth,
    version: 0,
  }));

  const bucket: 'd' | 'm' = metrics.width > 0 && metrics.width < desktopWidth ? 'm' : 'd';
  const estimate = estimateForWidth(metrics.width);

  const win = useMemo((): VirtualWindow => {
    if (!shouldVirtualize) {
      return { start: 0, end: jobs.length, paddingTop: 0, paddingBottom: 0, totalHeight: 0 };
    }
    const heights = readCachedHeights(ids, bucket, metrics.version);
    return computeWindow({
      ids,
      heights,
      estimate,
      scrollTop: Math.max(0, metrics.scrollTop - metrics.listOffsetTop),
      viewportHeight: metrics.viewportHeight,
    });
  }, [
    shouldVirtualize,
    jobs.length,
    ids,
    bucket,
    estimate,
    metrics.scrollTop,
    metrics.listOffsetTop,
    metrics.viewportHeight,
    metrics.version,
  ]);

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, layoutMeasurement } = event.nativeEvent;
      if (layoutMeasurement.height <= 0) {
        return;
      }
      const nextScrollTop = Math.round(contentOffset.y);
      const nextHeight = Math.round(layoutMeasurement.height);
      const nextWidth = Math.round(layoutMeasurement.width);
      scrollOffsets.set(scrollKey, nextScrollTop);
      if (!shouldVirtualize) {
        return;
      }
      setMetrics((prev) =>
        prev.scrollTop === nextScrollTop &&
        prev.viewportHeight === nextHeight &&
        prev.width === nextWidth
          ? prev
          : { ...prev, scrollTop: nextScrollTop, viewportHeight: nextHeight, width: nextWidth },
      );
    },
    [scrollKey, shouldVirtualize],
  );

  const handleViewportLayout = useCallback((event: LayoutChangeEvent) => {
    const nextHeight = Math.round(event.nativeEvent.layout.height);
    const nextWidth = Math.round(event.nativeEvent.layout.width);
    if (nextHeight <= 0) {
      return;
    }
    setMetrics((prev) =>
      prev.viewportHeight === nextHeight && prev.width === nextWidth
        ? prev
        : { ...prev, viewportHeight: nextHeight, width: nextWidth },
    );
  }, []);

  const handleListLayout = useCallback((event: LayoutChangeEvent) => {
    const nextOffsetTop = Math.round(event.nativeEvent.layout.y);
    setMetrics((prev) =>
      prev.listOffsetTop === nextOffsetTop ? prev : { ...prev, listOffsetTop: nextOffsetTop },
    );
  }, []);

  const handleContentSizeChange = useCallback(() => {
    if (restoredForKey.current === scrollKey) {
      return;
    }
    restoredForKey.current = scrollKey;
    const saved = scrollOffsets.get(scrollKey);
    if (saved && saved > 0) {
      scrollRef.current?.scrollTo({ y: saved, animated: false });
    }
  }, [scrollKey]);

  const attachListObserver = useCallback(
    (node: View | null) => {
      sliceRef.current = { ids, start: win.start, bucket };
      if (!shouldVirtualize || !(node instanceof HTMLElement)) {
        return;
      }
      if (typeof ResizeObserver === 'undefined') {
        return;
      }
      const idByEl = new WeakMap<Element, string>();
      const measure = (elements: ReadonlyArray<Element>) => {
        let changed = false;
        const currentBucket = sliceRef.current.bucket;
        for (const el of elements) {
          const id = idByEl.get(el);
          if (!id || !(el instanceof HTMLElement)) {
            continue;
          }
          const h = Math.round(el.getBoundingClientRect().height);
          if (h <= 0) {
            continue;
          }
          const key = cacheKeyOf(id, currentBucket);
          const prev = heightCache.get(key);
          if (prev === undefined || Math.abs(prev - h) >= 1) {
            heightCache.set(key, h);
            changed = true;
          }
        }
        if (changed) {
          setMetrics((prev) => ({ ...prev, version: prev.version + 1 }));
        }
      };

      const resize = new ResizeObserver((entries) => {
        measure(entries.map((entry) => entry.target));
      });

      const syncChildren = () => {
        resize.disconnect();
        const children = [...node.children];
        const snap = sliceRef.current;
        for (let i = 0; i < children.length; i += 1) {
          const el = children[i];
          const id = snap.ids[snap.start + i];
          if (el && id) {
            idByEl.set(el, id);
            resize.observe(el);
          }
        }
        measure(children);
      };

      syncChildren();
      const mutation =
        typeof MutationObserver === 'undefined' ? null : new MutationObserver(syncChildren);
      mutation?.observe(node, { childList: true });
      return () => {
        mutation?.disconnect();
        resize.disconnect();
      };
    },
    [shouldVirtualize, ids, win.start, bucket],
  );

  const visibleJobs = shouldVirtualize ? jobs.slice(win.start, win.end) : jobs;

  return (
    <PanelBody
      ref={scrollRef}
      scrollEventThrottle={16}
      onScroll={handleScroll}
      onLayout={handleViewportLayout}
      onContentSizeChange={handleContentSizeChange}
      contentContainerClassName="pb-8"
    >
      {header}
      {jobs.length === 0 ? (
        empty
      ) : (
        <List
          ref={attachListObserver}
          variant="flush"
          aria-label={ariaLabel}
          onLayout={handleListLayout}
          style={
            shouldVirtualize
              ? { paddingTop: win.paddingTop, paddingBottom: win.paddingBottom }
              : undefined
          }
        >
          {visibleJobs.map((job) => (
            <JobListRow key={job.id} job={job} fit={fits.get(job.id)} now={now} />
          ))}
        </List>
      )}
    </PanelBody>
  );
}
