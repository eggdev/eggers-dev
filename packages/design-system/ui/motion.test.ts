import { expect, test } from 'bun:test';

import * as Motion from '@repo/design-system/ui/motion';

test('every spring preset settles within its declared envelope and stays interruptible', () => {
  for (const name of Motion.springNames) {
    const preset: Motion.SpringPreset = Motion.springPresets[name];
    const simulation = Motion.sampleSpring(preset);
    const last = simulation.frames.at(-1);

    expect(preset.interruptible).toBe(true);
    expect(preset.nativeConfig).toEqual({
      stiffness: preset.stiffness,
      damping: preset.damping,
      mass: preset.mass,
    });
    expect(simulation.settleDurationMs).toBeLessThanOrEqual(preset.settleDurationMs);
    expect(last?.value).toBeGreaterThan(0.995);
    expect(last?.value).toBeLessThan(1.005);
    expect(simulation.maxOvershoot * 100).toBeLessThanOrEqual(preset.allowOvershootPx + 0.5);
  }
});

test('positive initial velocity accelerates early spring travel without diverging', () => {
  const still = Motion.sampleSpring(Motion.springPresets.sheet, { initialVelocity: 0 });
  const flung = Motion.sampleSpring(Motion.springPresets.sheet, { initialVelocity: 4 });
  const earlyStill = still.frames[5]?.value ?? 0;
  const earlyFlung = flung.frames[5]?.value ?? 0;

  expect(earlyFlung).toBeGreaterThan(earlyStill);
  expect(flung.frames.at(-1)?.value).toBeGreaterThan(0.99);
  expect(flung.frames.at(-1)?.value).toBeLessThan(1.01);
});

test('toCssLinearEasing produces valid linear(...) curves ending at 0 and 1', () => {
  for (const name of Motion.springNames) {
    const preset = Motion.springPresets[name];
    const curve = Motion.toCssLinearEasing(preset, 10);

    expect(curve).toMatch(/^linear\(0, .*, 1\)$/u);
    expect(preset.cssEasing).toMatch(/^(?:cubic-bezier|linear)\(/u);
  }
});

test('every haptic cue defines native kind, bounded intensity, trigger, and web feedback', () => {
  for (const name of Motion.hapticNames) {
    const cue = Motion.hapticCadence[name];

    expect(cue.intensity).toBeGreaterThan(0);
    expect(cue.intensity).toBeLessThanOrEqual(1);
    expect(cue.when.trim().length).toBeGreaterThan(10);
    expect(cue.webFeedback.trim().length).toBeGreaterThan(10);
  }
});
