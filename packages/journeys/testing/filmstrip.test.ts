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
