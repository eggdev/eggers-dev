import { expect, test } from 'bun:test';

import type { ChartSeries } from '@repo/design-system/ui/cartesian-chart-options';
import { areaChart } from '@repo/design-system/ui/web/area-chart';
import { Effect, Layer, Schema } from 'effect';
import { Html } from 'effect/ui/html';
import { HtmlPlay } from 'effect/ui/html/testing';
import { Locator, TestHost } from 'effect/ui/testing';

const series: ReadonlyArray<ChartSeries> = [
  { key: 'mobile', label: 'Mobile', token: 'data-2' },
  { key: 'desktop', label: 'Desktop', token: 'data-1' },
];
const january = { month: 'Jan', desktop: 186, mobile: 80 };
const AreaGradient = Html.component({
  name: 'WebAreaGradientRenderTest',
  model: Schema.Null,
  message: Schema.Never,
}).make({
  init: () => null,
  update: {},
  view: (h) =>
    h.div.children(
      ...[true, false].map((gradient) =>
        areaChart(h, {
          key: gradient ? 'gradient' : 'solid',
          title: gradient ? 'Gradient' : 'Solid',
          data: gradient
            ? [
                january,
                { month: 'Feb', desktop: 100, mobile: 140 },
                { month: 'Mar', desktop: 150, mobile: 60 },
              ]
            : [january],
          xKey: 'month',
          series,
          hoveredIndex: gradient ? null : 0,
          gradient,
          emptyMessage: 'No visitors',
        }),
      ),
    ),
});

test('web area charts render gradient fills, straight edges and square point marks', async () => {
  await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const play = yield* HtmlPlay.make(AreaGradient, {});
        const nodes = Locator.elements(play.root.container);
        expect(nodes.find((node) => node.attrs?.['id'] === 'gradient-fill-0')).toBeDefined();
        expect(
          nodes.map((node) => node.attrs).filter((attrs) => attrs?.['stop-opacity'] !== undefined),
        ).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ offset: '5%', 'stop-opacity': '0.8' }),
            expect.objectContaining({ offset: '95%', 'stop-opacity': '0.1' }),
          ]),
        );
        expect(nodes.some((node) => node.attrs?.['fill'] === 'url(#gradient-fill-0)')).toBe(true);
        // Without a gradient the fill is the series' data role.
        expect(nodes.some((node) => node.attrs?.['fill'] === 'var(--data-1-fill)')).toBe(true);
        const paths = nodes.filter((node) => node.tag === 'path').map((node) => node.attrs);
        expect(
          paths.filter(
            (attrs) =>
              /^M[^L]+L[^L]+L[^L]+$/u.test(attrs?.['d'] ?? '') && attrs?.['fill'] === 'none',
          ),
        ).toHaveLength(2);
        expect(
          paths.filter(
            (attrs) =>
              attrs?.['d']?.endsWith(' h 10 v 10 h -10 Z') && attrs['stroke'] === 'var(--bg)',
          ),
        ).toHaveLength(2);
      }),
    ).pipe(Effect.provide(Layer.mergeAll(TestHost.layer()))),
  );
});
