/** Lists up to this length render inline with no spacer padding or scroll observers. */
export const inlineListLimit = 40;

/** Extra rows kept mounted above and below the viewport so fast scrolls stay smooth. */
const defaultOverscan = 12;

/** Snap window shifts to row batches so scrolling avoids unnecessary React re-renders. */
const defaultBatch = 6;

/** Constant row height estimates (px) for pure, feedback-free window math. */
export const defaultRowEstimate = {
  desktop: 48,
  mobile: 88,
} as const;

export type VirtualWindow = {
  readonly start: number;
  readonly end: number;
  readonly paddingTop: number;
  readonly paddingBottom: number;
  readonly totalHeight: number;
};

/**
 * Pure constant-height window calculation. Because row geometry never feeds
 * back into state, padding updates cannot trigger a ResizeObserver/layout loop.
 */
export function computeWindow({
  count,
  estimate,
  scrollTop,
  viewportHeight,
  overscan = defaultOverscan,
  batch = defaultBatch,
}: {
  readonly count: number;
  readonly estimate: number;
  readonly scrollTop: number;
  readonly viewportHeight: number;
  readonly overscan?: number;
  readonly batch?: number;
}): VirtualWindow {
  if (count <= 0) {
    return { start: 0, end: 0, paddingTop: 0, paddingBottom: 0, totalHeight: 0 };
  }
  const safeEstimate = Math.max(1, estimate);
  const totalHeight = count * safeEstimate;
  const viewStart = Math.max(0, scrollTop);
  const viewEnd = viewStart + Math.max(1, viewportHeight);
  const firstVisible = Math.min(count - 1, Math.floor(viewStart / safeEstimate));
  const lastVisible = Math.min(count, Math.ceil(viewEnd / safeEstimate));
  const rawStart = Math.max(0, firstVisible - overscan);
  const rawEnd = Math.min(count, Math.max(firstVisible + 1, lastVisible) + overscan);
  const step = Math.max(1, batch);
  const start = Math.floor(rawStart / step) * step;
  const end = Math.min(count, Math.ceil(rawEnd / step) * step);
  const paddingTop = start * safeEstimate;
  const paddingBottom = Math.max(0, (count - end) * safeEstimate);
  return { start, end, paddingTop, paddingBottom, totalHeight };
}
