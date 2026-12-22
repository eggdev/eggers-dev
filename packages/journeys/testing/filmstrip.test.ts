import { expect, test } from 'bun:test';

import * as Filmstrip from '@repo/journeys/testing/filmstrip';
import type { OpticalMetrics } from '@repo/journeys/testing/filmstrip';

const clean: OpticalMetrics = {
  viewport: { width: 390, height: 844 },
  horizontalOverflowPx: 0,
  chromeAreaRatio: 0.14,
  leadingEdgeVariancePx: 0.5,
  smallTargets: [],
};

test('evaluateOptics passes clean optical metrics', () => {
  expect(Filmstrip.evaluateOptics(clean)).toEqual([]);
});

test('evaluateOptics flags overflow, chrome budget, leading-edge drift, and small targets', () => {
  const findings = Filmstrip.evaluateOptics(
    {
      viewport: { width: 390, height: 844 },
      horizontalOverflowPx: 14,
      chromeAreaRatio: 0.42,
      leadingEdgeVariancePx: 6.5,
      smallTargets: [{ label: 'Archive', width: 32, height: 32 }],
    },
    { maxChromeRatio: 0.25, maxLeadingVariancePx: 2, minTargetPx: 44 },
  );

  expect(findings.map((finding) => finding.kind)).toEqual([
    'horizontal-overflow',
    'chrome-budget',
    'leading-edge',
    'touch-target',
  ]);
  expect(findings[1]?.message).toContain('42%');
  expect(findings[1]?.message).toContain('25%');
  expect(findings[3]?.message).toContain('Archive');
});

test('buildFilmstripManifest returns a versioned manifest with ordered frames', () => {
  const manifest = Filmstrip.buildFilmstripManifest(
    'sheet-dismissal',
    { width: 390, height: 844 },
    [
      { label: 'before', offsetMs: 0, file: 'before.png', reducedMotion: false },
      { label: 'at-50ms', offsetMs: 50, file: 'at-50ms.png', reducedMotion: false },
      { label: 'settled', offsetMs: 260, file: 'settled.png', reducedMotion: false },
      { label: 'reduced', offsetMs: 0, file: 'reduced.png', reducedMotion: true },
    ],
  );

  expect(manifest).toMatchObject({
    schemaVersion: 1,
    name: 'sheet-dismissal',
    viewport: { width: 390, height: 844 },
  });
  expect(manifest.frames).toHaveLength(4);
});
