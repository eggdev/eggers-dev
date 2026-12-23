import { expect, test } from 'bun:test';

import * as InfiniteScroll from '@features/studio/web/infinite-scroll';
import { Effect, Schema } from 'effect';
import { UiSchema } from 'effect/ui';
import { Html, HtmlServer } from 'effect/ui/html';

const Message = UiSchema.TaggedEnum({
  LoadMore: {},
});

function renderFooter(
  options: Omit<InfiniteScroll.LoadMoreFooterOptions<typeof Message.Type>, 'onLoadMore'>,
) {
  const Fixture = Html.component({
    name: 'InfiniteScrollFooterFixture',
    model: Schema.Null,
    message: Message,
  }).make({
    init: () => null,
    update: { LoadMore: (state) => state },
    view: (h) =>
      h.div.children(
        InfiniteScroll.loadMoreFooter(h, {
          ...options,
          onLoadMore: Message.LoadMore(),
        }),
      ),
  });
  return Effect.runPromise(HtmlServer.renderToHtml(Fixture, {}));
}

test('loadMoreFooter renders nothing when total is zero', async () => {
  const rendered = await renderFooter({
    loaded: 0,
    total: 0,
    singular: 'job',
    plural: 'jobs',
    hasMore: false,
    loading: false,
    token: '',
  });
  expect(rendered.html).toContain('<div></div>');
  expect(rendered.html).not.toContain('Showing');
  expect(rendered.html).not.toContain('<button');
});

test('loadMoreFooter shows formatted counts without sentinel or button when hasMore is false', async () => {
  const rendered = await renderFooter({
    loaded: 1200,
    total: 1200,
    singular: 'company',
    plural: 'companies',
    hasMore: false,
    loading: false,
    token: '',
  });
  expect(rendered.html).toContain('Showing 1,200 of 1,200 companies');
  expect(rendered.html).toContain('tabular-nums');
  expect(rendered.html).not.toContain('Show more');
  expect(rendered.html).not.toContain('data-infinite-sentinel');
  expect(rendered.html).not.toContain('<button');
  expect(rendered.html).not.toContain('·');
  expect(rendered.html).not.toContain('Loading');

  const single = await renderFooter({
    loaded: 1,
    total: 1,
    singular: 'job',
    plural: 'jobs',
    hasMore: false,
    loading: false,
    token: '',
  });
  expect(single.html).toContain('Showing 1 of 1 job');
});

test('loadMoreFooter renders sentinel and accessible Show more button when hasMore is true', async () => {
  const idle = await renderFooter({
    loaded: 25,
    total: 1267,
    singular: 'opening',
    plural: 'openings',
    hasMore: true,
    loading: false,
    token: '1',
  });
  expect(idle.html).toContain('Showing 25 of 1,267 openings');
  expect(idle.html).toContain('Show more');
  expect(idle.html).toContain('<button');
  expect(idle.html).toContain('data-infinite-sentinel');
  expect(idle.html).toContain('aria-hidden="true"');
  expect(idle.html.indexOf('Show more')).toBeLessThan(idle.html.indexOf('data-infinite-sentinel'));
  expect(idle.html).not.toContain('aria-busy="true"');
  expect(idle.html).not.toContain('Loading');
  expect(idle.html).not.toContain('·');

  const loading = await renderFooter({
    loaded: 25,
    total: 1267,
    singular: 'opening',
    plural: 'openings',
    hasMore: true,
    loading: true,
    token: '1',
  });
  expect(loading.html).toContain('Showing 25 of 1,267 openings');
  expect(loading.html).toContain('<span aria-live="polite">Show more</span>');
  expect(loading.html).toContain('aria-busy="true"');
  expect(loading.html).toContain('disabled');
  expect(loading.html).not.toContain('Loading…');
  expect(loading.html).not.toContain('·');
});
