/** Lists up to this length render inline with no spacer padding or scroll observers. */
export const inlineListLimit = 40;

/** Extra rows kept mounted above and below the viewport so fast scrolls stay smooth. */
const defaultOverscan = 8;

/** Initial row height estimates (px) before a row's actual rendered height is measured. */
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
 * Computes the visible slice and spacer padding for a variable-height list
 * using cached per-item heights and a fallback estimate.
 */
export function computeWindow({
  ids,
  heights,
  estimate,
  scrollTop,
  viewportHeight,
  overscan = defaultOverscan,
}: {
  readonly ids: ReadonlyArray<string>;
  readonly heights: ReadonlyMap<string, number>;
  readonly estimate: number;
  readonly scrollTop: number;
  readonly viewportHeight: number;
  readonly overscan?: number;
}): VirtualWindow {
  const count = ids.length;
  if (count === 0) {
    return { start: 0, end: 0, paddingTop: 0, paddingBottom: 0, totalHeight: 0 };
  }
  const offsets: Array<number> = [0];
  let running = 0;
  for (const id of ids) {
    running += heights.get(id) ?? estimate;
    offsets.push(running);
  }
  const totalHeight = running;
  const viewStart = Math.max(0, scrollTop);
  const viewEnd = viewStart + Math.max(1, viewportHeight);

  let lo = 0;
  let hi = count - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((offsets[mid + 1] ?? 0) <= viewStart) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  const firstVisible = lo;

  let lastVisible = firstVisible;
  while (lastVisible < count && (offsets[lastVisible] ?? 0) < viewEnd) {
    lastVisible += 1;
  }

  const start = Math.max(0, firstVisible - overscan);
  const end = Math.min(count, Math.max(firstVisible + 1, lastVisible) + overscan);
  const paddingTop = offsets[start] ?? 0;
  const paddingBottom = Math.max(0, totalHeight - (offsets[end] ?? totalHeight));
  return { start, end, paddingTop, paddingBottom, totalHeight };
}
