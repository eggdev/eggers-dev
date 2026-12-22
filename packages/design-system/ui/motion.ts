/**
 * Shared spring physics and haptic cadence presets. Web and native adapters
 * consume the same named feel contracts so transitions, gestures, and tactile
 * cues stay coherent across platforms.
 */

export type NativeHapticKind =
  | 'selection'
  | 'impactLight'
  | 'impactMedium'
  | 'notificationSuccess'
  | 'notificationWarning'
  | 'notificationError';

export type SpringPreset = {
  readonly stiffness: number;
  readonly damping: number;
  readonly mass: number;
  readonly velocityScale: number;
  readonly interruptible: true;
  readonly allowOvershootPx: number;
  readonly settleDurationMs: number;
  readonly cssEasing: string;
  readonly nativeConfig: {
    readonly stiffness: number;
    readonly damping: number;
    readonly mass: number;
  };
};

export type HapticCue = {
  readonly nativeKind: NativeHapticKind;
  readonly intensity: number;
  readonly when: string;
  readonly webFeedback: string;
};

export type SpringSample = {
  readonly tMs: number;
  readonly value: number;
  readonly velocity: number;
};

export type SpringSimulation = {
  readonly frames: ReadonlyArray<SpringSample>;
  readonly settleDurationMs: number;
  readonly maxOvershoot: number;
};

const SETTLE_POSITION_EPSILON = 0.002;
const SETTLE_VELOCITY_EPSILON = 0.02;

function integrateSpring(
  config: Pick<SpringPreset, 'stiffness' | 'damping' | 'mass'>,
  initialVelocity: number,
  dtMs: number,
  maxSteps: number,
): SpringSample[] {
  const dt = dtMs / 1000;
  let position = 0;
  let velocity = initialVelocity;
  const frames: SpringSample[] = [{ tMs: 0, value: position, velocity }];

  for (let step = 1; step <= maxSteps; step += 1) {
    const substeps = 4;
    const h = dt / substeps;
    for (let sub = 0; sub < substeps; sub += 1) {
      const acceleration =
        (-config.stiffness * (position - 1) - config.damping * velocity) / config.mass;
      velocity += acceleration * h;
      position += velocity * h;
    }
    frames.push({
      tMs: Number((step * dtMs).toFixed(2)),
      value: position,
      velocity,
    });
  }
  return frames;
}

/**
 * Integrates a unit step response (0 -> 1) deterministically using semi-implicit
 * Euler substeps so motion tests can verify settle time, overshoot, and velocity
 * handoff without a browser.
 */
export function sampleSpring(
  preset: SpringPreset,
  options: {
    readonly initialVelocity?: number;
    readonly steps?: number;
    readonly dtMs?: number;
  } = {},
): SpringSimulation {
  const dtMs = options.dtMs ?? 4;
  const maxSteps = options.steps ?? Math.ceil((preset.settleDurationMs * 1.5) / dtMs);
  const initialVelocity = (options.initialVelocity ?? 0) * preset.velocityScale;
  const frames = integrateSpring(preset, initialVelocity, dtMs, maxSteps);

  let maxOvershoot = 0;
  let lastUnsettledIndex = 0;
  for (let index = 0; index < frames.length; index += 1) {
    const frame = frames[index];
    if (!frame) {
      continue;
    }
    maxOvershoot = Math.max(maxOvershoot, frame.value - 1);
    const settled =
      Math.abs(frame.value - 1) <= SETTLE_POSITION_EPSILON &&
      Math.abs(frame.velocity) <= SETTLE_VELOCITY_EPSILON;
    if (!settled) {
      lastUnsettledIndex = index;
    }
  }

  const settleFrame = frames[Math.min(lastUnsettledIndex + 1, frames.length - 1)];
  return {
    frames,
    settleDurationMs: settleFrame ? Math.round(settleFrame.tMs) : 0,
    maxOvershoot: Number(maxOvershoot.toFixed(4)),
  };
}

/**
 * Converts a spring preset into a CSS `linear(...)` easing function sampled
 * across the preset's settle duration.
 */
export function toCssLinearEasing(preset: SpringPreset, points = 12): string {
  const count = Math.max(4, Math.floor(points));
  const dtMs = preset.settleDurationMs / (count - 1);
  const frames = integrateSpring(preset, 0, dtMs, count - 1);
  const stops = frames.map((frame, index) => {
    if (index === 0) {
      return '0';
    }
    if (index === frames.length - 1) {
      return '1';
    }
    return Number(frame.value.toFixed(3)).toString();
  });
  return `linear(${stops.join(', ')})`;
}

export const springPresets = {
  snappy: {
    stiffness: 420,
    damping: 36,
    mass: 1,
    velocityScale: 1,
    interruptible: true,
    allowOvershootPx: 1,
    settleDurationMs: 400,
    cssEasing: 'cubic-bezier(0.22, 1, 0.36, 1)',
    nativeConfig: { stiffness: 420, damping: 36, mass: 1 },
  },
  sheet: {
    stiffness: 300,
    damping: 34,
    mass: 1,
    velocityScale: 1,
    interruptible: true,
    allowOvershootPx: 1.5,
    settleDurationMs: 520,
    cssEasing: 'cubic-bezier(0.2, 0.95, 0.28, 1)',
    nativeConfig: { stiffness: 300, damping: 34, mass: 1 },
  },
  detent: {
    stiffness: 380,
    damping: 32,
    mass: 1,
    velocityScale: 0.9,
    interruptible: true,
    allowOvershootPx: 2.5,
    settleDurationMs: 480,
    cssEasing: 'cubic-bezier(0.24, 1.04, 0.36, 1)',
    nativeConfig: { stiffness: 380, damping: 32, mass: 1 },
  },
  settled: {
    stiffness: 240,
    damping: 32,
    mass: 1,
    velocityScale: 0.8,
    interruptible: true,
    allowOvershootPx: 0.5,
    settleDurationMs: 620,
    cssEasing: 'cubic-bezier(0.25, 0.96, 0.35, 1)',
    nativeConfig: { stiffness: 240, damping: 32, mass: 1 },
  },
  gestureReturn: {
    stiffness: 340,
    damping: 37,
    mass: 1,
    velocityScale: 1,
    interruptible: true,
    allowOvershootPx: 0.5,
    settleDurationMs: 520,
    cssEasing: 'cubic-bezier(0.23, 1, 0.32, 1)',
    nativeConfig: { stiffness: 340, damping: 37, mass: 1 },
  },
} as const satisfies globalThis.Record<string, SpringPreset>;

export type SpringName = keyof typeof springPresets;

export const springNames: ReadonlyArray<SpringName> = [
  'snappy',
  'sheet',
  'detent',
  'settled',
  'gestureReturn',
];

export const hapticCadence = {
  selection: {
    nativeKind: 'selection',
    intensity: 0.35,
    when: 'Opening a contextual picker, changing a segmented choice, or canceling a gesture back to rest.',
    webFeedback: 'Immediate highlight swap with a quick press scale of 0.98 on pointer down.',
  },
  threshold: {
    nativeKind: 'impactLight',
    intensity: 0.55,
    when: 'Crossing a swipe or drag threshold before releasing the finger.',
    webFeedback: 'Subtle color shift and icon scale cue confirming release will act.',
  },
  commit: {
    nativeKind: 'notificationSuccess',
    intensity: 0.8,
    when: 'Completing a primary state transition such as archiving, marking done, or saving.',
    webFeedback: 'Crisp resting transition into the updated state with a clear pending receipt.',
  },
  destructiveWarning: {
    nativeKind: 'notificationWarning',
    intensity: 0.9,
    when: 'Revealing a destructive confirmation or crossing a terminal swipe threshold.',
    webFeedback:
      'Distinct destructive surface tone and explicit confirmation copy before mutation.',
  },
  refusal: {
    nativeKind: 'notificationError',
    intensity: 1,
    when: 'A server refusal rejects an edit and restores confirmed values.',
    webFeedback: 'Inline error alert with icon, border, recovery text, and preserved input.',
  },
} as const satisfies globalThis.Record<string, HapticCue>;

export type HapticName = keyof typeof hapticCadence;

export const hapticNames: ReadonlyArray<HapticName> = [
  'selection',
  'threshold',
  'commit',
  'destructiveWarning',
  'refusal',
];
