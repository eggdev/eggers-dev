import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import type { Page } from '@playwright/test';

/**
 * Captures motion filmstrips and measures optical layout hygiene so vision
 * agents and journeys can inspect temporal motion, alignment rhythm, touch
 * targets, overflow, and content-to-chrome ratio beyond a single static PNG.
 */

export type FilmstripFrame = {
  readonly label: string;
  readonly offsetMs: number;
  readonly file: string;
  readonly reducedMotion: boolean;
};

export type FilmstripManifest = {
  readonly schemaVersion: 1;
  readonly name: string;
  readonly viewport: { readonly width: number; readonly height: number };
  readonly frames: ReadonlyArray<FilmstripFrame>;
};

export type TouchTargetMiss = {
  readonly label: string;
  readonly width: number;
  readonly height: number;
};

export type OpticalMetrics = {
  readonly viewport: { readonly width: number; readonly height: number };
  readonly horizontalOverflowPx: number;
  readonly chromeAreaRatio: number;
  readonly leadingEdgeVariancePx: number;
  readonly smallTargets: ReadonlyArray<TouchTargetMiss>;
};

export type OpticalThresholds = {
  readonly minTargetPx?: number;
  readonly maxChromeRatio?: number;
  readonly maxLeadingVariancePx?: number;
};

export type OpticalFinding = {
  readonly kind: 'touch-target' | 'chrome-budget' | 'leading-edge' | 'horizontal-overflow';
  readonly message: string;
};

export const defaultOpticalThresholds: Required<OpticalThresholds> = {
  minTargetPx: 44,
  maxChromeRatio: 0.35,
  maxLeadingVariancePx: 2,
};

/** Evaluates measured optical metrics against the declared thresholds. */
export function evaluateOptics(
  metrics: OpticalMetrics,
  thresholds: OpticalThresholds = {},
): OpticalFinding[] {
  const limits = { ...defaultOpticalThresholds, ...thresholds };
  const findings: OpticalFinding[] = [];

  if (metrics.horizontalOverflowPx > 0.5) {
    findings.push({
      kind: 'horizontal-overflow',
      message: `Page overflows horizontally by ${Math.round(metrics.horizontalOverflowPx)}px at ${metrics.viewport.width}px width.`,
    });
  }
  if (metrics.chromeAreaRatio > limits.maxChromeRatio) {
    const pct = Math.round(metrics.chromeAreaRatio * 100);
    const maxPct = Math.round(limits.maxChromeRatio * 100);
    findings.push({
      kind: 'chrome-budget',
      message: `Chrome occupies ${pct}% of the viewport, above the ${maxPct}% budget.`,
    });
  }
  if (metrics.leadingEdgeVariancePx > limits.maxLeadingVariancePx) {
    findings.push({
      kind: 'leading-edge',
      message: `Primary leading edges drift by ${Math.round(metrics.leadingEdgeVariancePx * 10) / 10}px (limit ${limits.maxLeadingVariancePx}px).`,
    });
  }
  for (const target of metrics.smallTargets) {
    findings.push({
      kind: 'touch-target',
      message: `Control "${target.label}" is ${Math.round(target.width)}x${Math.round(target.height)}px, below ${limits.minTargetPx}x${limits.minTargetPx}px.`,
    });
  }
  return findings;
}

export type FilmstripOptions = {
  readonly interaction: () => Promise<void>;
  readonly undo?: () => Promise<void>;
  readonly offsetsMs?: ReadonlyArray<number>;
  readonly outputDir?: string;
};

/**
 * Captures key frames before, during, after, and with reduced motion into
 * `test-results/visual/filmstrips/<name>/`, writing `manifest.json`.
 */
export async function captureFilmstrip(
  page: Page,
  name: string,
  options: FilmstripOptions,
): Promise<FilmstripManifest> {
  const dir = options.outputDir ?? path.join('test-results/visual/filmstrips', name);
  await mkdir(dir, { recursive: true });
  const viewport = page.viewportSize() ?? { width: 0, height: 0 };
  const offsets = options.offsetsMs ?? [50, 120, 260];
  const frames: FilmstripFrame[] = [];

  const snapFrame = async (label: string, offsetMs: number, reducedMotion: boolean) => {
    const file = `${label}.png`;
    await page.screenshot({ path: path.join(dir, file), scale: 'css' });
    frames.push({ label, offsetMs, file, reducedMotion });
  };

  await snapFrame('before', 0, false);
  let previous = 0;
  const captureInMotion = async () => {
    for (const offset of offsets) {
      const wait = Math.max(0, offset - previous);
      if (wait > 0) {
        await page.waitForTimeout(wait);
      }
      previous = offset;
      await snapFrame(`at-${offset}ms`, offset, false);
    }
  };
  const interaction = (async () => {
    await options.interaction();
  })();
  const results = await Promise.allSettled([interaction, captureInMotion()]);
  for (const result of results) {
    if (result.status === 'rejected') {
      throw result.reason;
    }
  }
  await snapFrame('settled', previous, false);

  if (options.undo) {
    await options.undo();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    try {
      await options.interaction();
      await snapFrame('reduced', 0, true);
      await options.undo();
    } finally {
      await page.emulateMedia({ reducedMotion: null });
    }
  }

  const manifest: FilmstripManifest = { schemaVersion: 1, name, viewport, frames };
  await writeFile(path.join(dir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

/**
 * Measures touch targets, horizontal overflow, chrome area share, and
 * leading-edge alignment variance on the currently rendered page.
 */
export async function auditOptics(
  page: Page,
  thresholds: OpticalThresholds = {},
): Promise<{ readonly metrics: OpticalMetrics; readonly findings: OpticalFinding[] }> {
  const minTarget = thresholds.minTargetPx ?? defaultOpticalThresholds.minTargetPx;
  const viewportAndOverflow = await page.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
    horizontalOverflowPx: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
  }));
  const chromeAreaRatio = await page.evaluate(
    ({ width, height }) => {
      const selectors = 'header, nav, [role="banner"], [role="navigation"], [role="toolbar"]';
      const clipped: { left: number; right: number; top: number; bottom: number }[] = [];
      for (const el of document.querySelectorAll(selectors)) {
        const style = window.getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        if (
          style.display === 'none' ||
          style.visibility === 'hidden' ||
          Number(style.opacity) === 0 ||
          rect.width <= 0 ||
          rect.height <= 0
        ) {
          continue;
        }
        const left = Math.max(rect.left, 0);
        const right = Math.min(rect.right, width);
        const top = Math.max(rect.top, 0);
        const bottom = Math.min(rect.bottom, height);
        if (right > left && bottom > top) {
          clipped.push({ left, right, top, bottom });
        }
      }
      const boundaries = [...new Set(clipped.flatMap(({ left, right }) => [left, right]))].toSorted(
        (a, b) => a - b,
      );
      let area = 0;
      for (const [index, left] of boundaries.entries()) {
        const right = boundaries[index + 1];
        if (right === undefined) {
          break;
        }
        const spans = clipped
          .filter((rect) => rect.left <= left && rect.right >= right)
          .toSorted((a, b) => a.top - b.top);
        let covered = 0;
        for (const { top, bottom } of spans) {
          area += (right - left) * Math.max(0, bottom - Math.max(top, covered));
          covered = Math.max(covered, bottom);
        }
      }
      return Number(Math.min(1, area / Math.max(1, width * height)).toFixed(4));
    },
    { width: viewportAndOverflow.width, height: viewportAndOverflow.height },
  );
  const leadingEdgeVariancePx = await page.evaluate(() => {
    const main = document.querySelector('main') ?? document.body;
    const edges: number[] = [];
    for (const el of main.querySelectorAll('h1, h2, [role="heading"], [data-row]')) {
      const style = window.getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      if (
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        Number(style.opacity) !== 0 &&
        rect.width > 0 &&
        rect.height > 0
      ) {
        edges.push(rect.left);
      }
    }
    return edges.length > 1 ? Number((Math.max(...edges) - Math.min(...edges)).toFixed(2)) : 0;
  });
  const smallTargets = await page.evaluate((minSize) => {
    const touchViewport =
      window.innerWidth <= 500 || window.matchMedia('(pointer: coarse)').matches;
    if (!touchViewport) {
      return [];
    }
    const selectors = 'button, a[href], input, select, textarea, [role="button"]';
    const found: { label: string; width: number; height: number }[] = [];
    const checkNodes = [...document.querySelectorAll(selectors)].filter((el) => {
      if (el.closest('[inert], [aria-hidden="true"]')) {
        return false;
      }
      const style = window.getComputedStyle(el);
      const rect = el.getBoundingClientRect();
      return (
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        Number(style.opacity) !== 0 &&
        rect.width > 0 &&
        rect.height > 0
      );
    });
    for (const el of checkNodes) {
      let { width, height } = el.getBoundingClientRect();
      const after = window.getComputedStyle(el, '::after');
      if (after.content !== 'none' && after.content !== 'normal') {
        width = Math.max(width, Number(after.width.replace(/px$/u, '')) || 0);
        height = Math.max(height, Number(after.height.replace(/px$/u, '')) || 0);
      }
      const labelled =
        el.getAttribute('role') === 'switch' ||
        (el.tagName === 'INPUT' && ['checkbox', 'radio'].includes(el.getAttribute('type') ?? ''))
          ? el.closest('label')?.getBoundingClientRect()
          : undefined;
      if (labelled) {
        width = Math.max(width, labelled.width);
        height = Math.max(height, labelled.height);
      }
      if (width < minSize || height < minSize) {
        const label =
          el.getAttribute('aria-label') ??
          el.textContent?.trim().slice(0, 40) ??
          el.tagName.toLowerCase();
        found.push({ label, width, height });
      }
    }
    return found;
  }, minTarget);

  const metrics: OpticalMetrics = {
    viewport: { width: viewportAndOverflow.width, height: viewportAndOverflow.height },
    horizontalOverflowPx: viewportAndOverflow.horizontalOverflowPx,
    chromeAreaRatio,
    leadingEdgeVariancePx,
    smallTargets,
  };
  return { metrics, findings: evaluateOptics(metrics, thresholds) };
}
