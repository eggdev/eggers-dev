import { infiniteSentinel } from '@repo/application/ui/infinite-sentinel';
import { button } from '@repo/design-system/ui/web/button';
import * as Typography from '@repo/design-system/ui/web/typography';
import { Mount } from 'effect/ui';
import type { Html } from 'effect/ui/html';

export type LoadMoreFooterOptions<M> = {
  readonly loaded: number;
  readonly total: number;
  readonly singular: string;
  readonly plural: string;
  readonly hasMore: boolean;
  readonly loading: boolean;
  readonly token: string;
  readonly onLoadMore: M;
};

/** Formats the loaded-vs-total count summary without middle-dot separators. */
function loadedCountLabel(loaded: number, total: number, singular: string, plural: string): string {
  const shown = Math.min(Math.max(0, loaded), total);
  const unit = total === 1 ? singular : plural;
  return `Showing ${shown.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} ${unit}`;
}

/**
 * Renders a quiet tabular-nums count summary with an auto-loading intersection
 * sentinel and an accessible fallback button whenever more rows are available.
 */
export function loadMoreFooter<M>(h: Html.H<M>, options: LoadMoreFooterOptions<M>) {
  const { loaded, total, singular, plural, hasMore, loading, token, onLoadMore } = options;
  if (total <= 0) {
    return null;
  }
  const summary = loadedCountLabel(loaded, total, singular, plural);

  return h.div
    .key(`load-more-${loaded}-${total}`)
    .class('flex flex-col items-start gap-2 pt-3')
    .children(
      Typography.muted(h, { className: 'tabular-nums' }).children(summary),
      hasMore &&
        button(h, {
          variant: 'secondary',
          label: 'Show more',
          loading,
          onPress: onLoadMore,
        }),
      hasMore &&
        h.div
          .key('infinite-sentinel')
          .attr('data-infinite-sentinel', '')
          .attr('aria-hidden', 'true')
          .class('h-1 w-full')
          .onMount(
            infiniteSentinel({ enabled: !loading, token }).pipe(Mount.map(() => onLoadMore)),
          ),
    );
}
