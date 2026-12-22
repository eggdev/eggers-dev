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
} from 'react-native';

/** Scroll offsets remembered per view key so Back returns to the same row. */
const scrollOffsets = new Map<string, number>();

const desktopWidth = 1024;
const defaultViewport = 800;
const layoutTolerance = 16;

function estimateForWidth(width: number): number {
  return width > 0 && width < desktopWidth ? defaultRowEstimate.mobile : defaultRowEstimate.desktop;
}

/**
 * Scrollable Jobs list that mounts only the visible row slice (plus overscan)
 * once a list exceeds `inlineListLimit`. Uses pure constant-height math and
 * padding directly on `role="list"` so every child stays a `role="listitem"`
 * (Axe-clean, zero wrapper nodes, zero ResizeObserver/layout feedback loops).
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
  const shouldVirtualize = jobs.length > inlineListLimit;

  const [layout, setLayout] = useState<{
    scrollTop: number;
    viewportHeight: number;
    listOffsetTop: number;
    isMobile: boolean;
  }>(() => ({
    scrollTop: scrollOffsets.get(scrollKey) ?? 0,
    viewportHeight: defaultViewport,
    listOffsetTop: 0,
    isMobile: false,
  }));

  const estimate = layout.isMobile ? defaultRowEstimate.mobile : defaultRowEstimate.desktop;

  const win = useMemo((): VirtualWindow => {
    if (!shouldVirtualize) {
      return { start: 0, end: jobs.length, paddingTop: 0, paddingBottom: 0, totalHeight: 0 };
    }
    return computeWindow({
      count: jobs.length,
      estimate,
      scrollTop: Math.max(0, layout.scrollTop - layout.listOffsetTop),
      viewportHeight: layout.viewportHeight,
    });
  }, [
    shouldVirtualize,
    jobs.length,
    estimate,
    layout.scrollTop,
    layout.listOffsetTop,
    layout.viewportHeight,
  ]);

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, layoutMeasurement } = event.nativeEvent;
      if (layoutMeasurement.height <= 0) {
        return;
      }
      const nextScrollTop = Math.max(0, Math.round(contentOffset.y));
      scrollOffsets.set(scrollKey, nextScrollTop);
      if (!shouldVirtualize) {
        return;
      }
      const nextIsMobile = estimateForWidth(layoutMeasurement.width) === defaultRowEstimate.mobile;
      setLayout((prev) => {
        const prevWindow = computeWindow({
          count: jobs.length,
          estimate: prev.isMobile ? defaultRowEstimate.mobile : defaultRowEstimate.desktop,
          scrollTop: Math.max(0, prev.scrollTop - prev.listOffsetTop),
          viewportHeight: prev.viewportHeight,
        });
        const nextWindow = computeWindow({
          count: jobs.length,
          estimate: nextIsMobile ? defaultRowEstimate.mobile : defaultRowEstimate.desktop,
          scrollTop: Math.max(0, nextScrollTop - prev.listOffsetTop),
          viewportHeight: Math.max(1, Math.round(layoutMeasurement.height)),
        });
        if (
          prev.isMobile === nextIsMobile &&
          prevWindow.start === nextWindow.start &&
          prevWindow.end === nextWindow.end
        ) {
          return prev;
        }
        return {
          ...prev,
          scrollTop: nextScrollTop,
          viewportHeight: Math.max(1, Math.round(layoutMeasurement.height)),
          isMobile: nextIsMobile,
        };
      });
    },
    [scrollKey, shouldVirtualize, jobs.length],
  );

  const handleViewportLayout = useCallback((event: LayoutChangeEvent) => {
    const nextHeight = Math.round(event.nativeEvent.layout.height);
    const nextIsMobile =
      estimateForWidth(event.nativeEvent.layout.width) === defaultRowEstimate.mobile;
    if (nextHeight <= 0) {
      return;
    }
    setLayout((prev) =>
      prev.isMobile === nextIsMobile && Math.abs(prev.viewportHeight - nextHeight) < layoutTolerance
        ? prev
        : { ...prev, viewportHeight: nextHeight, isMobile: nextIsMobile },
    );
  }, []);

  const handleListLayout = useCallback((event: LayoutChangeEvent) => {
    const nextOffsetTop = Math.round(event.nativeEvent.layout.y);
    setLayout((prev) =>
      Math.abs(prev.listOffsetTop - nextOffsetTop) < layoutTolerance
        ? prev
        : { ...prev, listOffsetTop: nextOffsetTop },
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

  const visibleJobs = shouldVirtualize ? jobs.slice(win.start, win.end) : jobs;

  return (
    <PanelBody
      ref={scrollRef}
      scrollEventThrottle={32}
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
