import type { Locator, Page } from '@playwright/test';
import type { MotionAxis } from '@repo/journeys/types/steps';

/**
 * Makes the feel of a motion a number, with full and with reduced motion, for
 * a pull request to quote. See docs/contributing/end-to-end-testing.md#motion.
 */

/** The box of an element, in CSS pixels, and when it was read, in ms from the first frame. */
export type MotionFrame = { t: number; x: number; y: number; width: number; height: number };

/** What one run did, in CSS pixels rounded to 0.1. `between` counts frames strictly between the ends. */
type MotionRun = {
  frames: number;
  between: number;
  /**
   * The frames that changed the box. A jump has 1. A layout that settles
   * before the jump, or in its frame, adds 1.
   */
  steps: number;
  durationMs: number;
  from: number;
  to: number;
  /** The largest retreat from the farthest point reached. 0 means monotonic. */
  reversalPx: number;
  /** How far the last box is from the target box, on its farthest side. */
  offTargetPx: number;
  /** Geometry transitions and animations, CSS or script, that ran on the element or an ancestor. */
  transitions: number;
};

/** The report of `expectMotion`: the animated run, and the run with reduced motion. */
export type Motion = { name: string; axis: MotionAxis; run: MotionRun; reduced: MotionRun };

const tolerancePx = 0.5;
const round = (value: number) => Math.round(value * 10) / 10;
const sides = ['x', 'y', 'width', 'height'] as const;

/** The report of sampled `frames` on `axis`, against the box the motion should end on. */
export function motionOf(
  frames: ReadonlyArray<MotionFrame>,
  axis: MotionAxis,
  target: Omit<MotionFrame, 't'>,
): Omit<MotionRun, 'transitions'> {
  const [first, last] = [frames[0], frames.at(-1)];
  if (first === undefined || last === undefined) {
    throw new Error('The motion sampled no frame. Check that the element is on the page.');
  }
  const values = frames.map((frame) => frame[axis]);
  const [from, to] = [first[axis], last[axis]];
  // From the farthest point reached, so a spring that passes its end shows its full overshoot.
  const direction = Math.sign(to - from) || 1;
  let [farthest, reversal] = [from * direction, 0];
  for (const value of values) {
    farthest = Math.max(farthest, value * direction);
    reversal = Math.max(reversal, farthest - value * direction);
  }
  const changed = frames.map((frame, index) => {
    const before = frames[index - 1];
    return (
      before !== undefined && sides.some((side) => Math.abs(frame[side] - before[side]) > 0.01)
    );
  });
  const moved = frames.flatMap((frame, index) =>
    changed[index] ? [{ from: frames[index - 1]?.t ?? frame.t, to: frame.t }] : [],
  );
  // A press feedback travels about 1px, so any distinct value between the ends counts.
  const [lo, hi] = [Math.min(from, to) + 0.01, Math.max(from, to) - 0.01];
  return {
    frames: frames.length,
    between: values.filter((value) => value > lo && value < hi).length,
    steps: moved.length,
    durationMs: round((moved.at(-1)?.to ?? 0) - (moved[0]?.from ?? 0)),
    from: round(from),
    to: round(to),
    reversalPx: round(reversal),
    offTargetPx: round(Math.max(...sides.map((side) => Math.abs(last[side] - target[side])))),
  };
}

/**
 * Reads the box of `element` on every animation frame, from a settled box
 * until `interaction` has resolved, no animation runs on the element or an
 * ancestor, and the box has kept still for 6 frames. A box that never settles fails.
 */
async function sampleMotion(element: Locator, interaction: () => Promise<void>) {
  const handle = await element.elementHandle();
  if (handle === null) {
    throw new Error('The motion has no element to sample.');
  }
  // Returns once the box has kept still for 3 frames, so the motion starts from a settled box.
  await handle.evaluate((node) => {
    const frames: MotionFrame[] = [];
    const { promise, resolve, reject } = Promise.withResolvers<Sampled>();
    // A starved runner can skip every frame of a short motion. These events fire all the same.
    const sampled = { frames, transitions: 0 };
    let ready = false;
    const geometry =
      /^(?:transform|translate|scale|rotate|width|height|top|left|right|bottom|inset|margin)/u;
    const count = (event: Event) => {
      const property = event instanceof TransitionEvent ? event.propertyName : 'transform';
      if (
        ready &&
        event.target instanceof Element &&
        event.target.contains(node) &&
        geometry.test(property)
      ) {
        sampled.transitions += 1;
      }
    };
    document.addEventListener('transitionrun', count, true);
    document.addEventListener('animationstart', count, true);
    // A script animation fires no event, so each one is counted the first frame it is seen running.
    const scripted = new Set<Animation>();
    const countScripted = () => {
      for (let item: Element | null = node; item; item = item.parentElement) {
        for (const animation of item.getAnimations()) {
          const css = animation instanceof CSSTransition || animation instanceof CSSAnimation;
          const keyframes =
            animation.effect instanceof KeyframeEffect ? animation.effect.getKeyframes() : [];
          if (
            !css &&
            animation.playState === 'running' &&
            !scripted.has(animation) &&
            keyframes.some((keyframe) => Object.keys(keyframe).some((key) => geometry.test(key)))
          ) {
            scripted.add(animation);
            sampled.transitions += 1;
          }
        }
      }
    };
    const started = Promise.withResolvers<null>();
    // Install the observer before the interaction, which can outlast the sampler.
    const result = promise.then(
      (value) => ({ value, error: '' }),
      (error: Error) => ({ value: null, error: error.message }),
    );
    let frameId = 0;
    const cleanup = () => {
      cancelAnimationFrame(frameId);
      document.removeEventListener('transitionrun', count, true);
      document.removeEventListener('animationstart', count, true);
    };
    const state = { done: false, result, cleanup };
    Reflect.set(window, '__clutchMotion', state);
    const start = performance.now();
    let calm = 0;
    const running = () => {
      for (let item: Element | null = node; item; item = item.parentElement) {
        if (item.getAnimations().some((animation) => animation.playState === 'running')) {
          return true;
        }
      }
      return false;
    };
    const tick = (now: number) => {
      const box = node.getBoundingClientRect();
      const frame = { t: now - start, x: box.x, y: box.y, width: box.width, height: box.height };
      const last = frames.at(-1);
      const keys = ['x', 'y', 'width', 'height'] as const;
      calm = last && keys.every((key) => Math.abs(frame[key] - last[key]) < 0.01) ? calm + 1 : 0;
      frames.push(frame);
      if (ready) {
        countScripted();
      }
      if (!ready && calm >= 3 && !running()) {
        ready = true;
        frames.splice(0, frames.length - 1);
        started.resolve(null);
      } else if (!ready && now - start > 3000) {
        cleanup();
        Reflect.deleteProperty(window, '__clutchMotion');
        started.reject(new Error('The element kept moving for 3 s before the motion.'));
        return;
      }
      if (state.done && calm >= 6 && !running()) {
        cleanup();
        resolve(sampled);
      } else if (now - start > 6000) {
        cleanup();
        reject(new Error('The element did not settle within 6 s of the motion.'));
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };
    frameId = requestAnimationFrame(tick);
    return started.promise;
  });
  try {
    await interaction();
    return await handle.evaluate(async () => {
      const state: {
        done: boolean;
        result: Promise<{ readonly value: Sampled | null; readonly error: string }>;
      } = Reflect.get(window, '__clutchMotion');
      state.done = true;
      const result = await state.result;
      if (result.value === null) {
        throw new Error(result.error);
      }
      return result.value;
    });
  } finally {
    // A navigation or close already disposed the old document and all its listeners.
    try {
      await handle.evaluate(() => {
        const state: { cleanup: () => void } | undefined = Reflect.get(window, '__clutchMotion');
        state?.cleanup();
        Reflect.deleteProperty(window, '__clutchMotion');
      });
    } catch {
      // When the target disappeared with its document, the browser already cleaned up.
    }
    await handle.dispose();
  }
}

/** The frames of one run, and the geometry transitions and animations that ran during it. */
type Sampled = { frames: MotionFrame[]; transitions: number };

/** One motion to prove. `undo` puts the element back, so the reduced run starts from the same box. */
type MotionCase = {
  name: string;
  element: Locator;
  axis: MotionAxis;
  interaction: () => Promise<void>;
  undo: () => Promise<void>;
  /** The motion jumps even with full motion. */
  instant?: boolean;
  /** Maximum reversal in pixels before reporting overshoot. Defaults to 0.5px. */
  maxOvershootPx?: number;
  /** Minimum settled duration in milliseconds. */
  minDurationMs?: number;
  /** Maximum settled duration in milliseconds. */
  maxDurationMs?: number;
};

/**
 * A run is instant when no geometry transition or animation ran, and the box
 * changed on at most 2 frames: the jump, and a layout that settles around it.
 */
const isInstant = (run: MotionRun) => run.transitions === 0 && run.steps <= 2;

/** Optional spring envelope rules for `motionProblems`. */
export type MotionExpectation = {
  readonly instant?: boolean;
  readonly maxOvershootPx?: number;
  readonly minDurationMs?: number;
  readonly maxDurationMs?: number;
};

/** Each rule of `expectMotion` that `motion` breaks, as a sentence. */
export function motionProblems(
  { name, axis, run, reduced }: Motion,
  options: MotionExpectation = {},
) {
  const instant = options.instant ?? false;
  const maxOvershootPx = options.maxOvershootPx ?? tolerancePx;
  return [
    run.offTargetPx > tolerancePx &&
      `${name} ends ${run.offTargetPx}px from the box it ends on with no motion.`,
    run.reversalPx > maxOvershootPx &&
      (options.maxOvershootPx === undefined
        ? `${name} moves back ${run.reversalPx}px on ${axis}: an overshoot or a bounce.`
        : `${name} moves back ${run.reversalPx}px on ${axis}: overshoot exceeds ${maxOvershootPx}px.`),
    options.minDurationMs !== undefined &&
      !instant &&
      run.durationMs < options.minDurationMs &&
      `${name} finishes in ${run.durationMs}ms, faster than ${options.minDurationMs}ms.`,
    options.maxDurationMs !== undefined &&
      run.durationMs > options.maxDurationMs &&
      `${name} finishes in ${run.durationMs}ms, slower than ${options.maxDurationMs}ms.`,
    !instant &&
      isInstant(run) &&
      `${name} jumps from ${run.from} to ${run.to} on ${axis} with no animation.`,
    !isInstant(reduced) &&
      `${name} still animates with reduced motion (${reduced.transitions} transitions, ${reduced.steps} frames that moved). Zero its speed token under prefers-reduced-motion.`,
  ].filter((problem): problem is string => typeof problem === 'string');
}

/** Runs `motion`, undoes it, and runs it reduced, whose last box is the target. Throws on a broken rule. */
export async function expectMotion(page: Page, motion: MotionCase): Promise<Motion> {
  const full = await sampleMotion(motion.element, motion.interaction);
  await sampleMotion(motion.element, motion.undo);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  try {
    const reduced = await sampleMotion(motion.element, motion.interaction);
    await sampleMotion(motion.element, motion.undo);
    const target = reduced.frames.at(-1) ?? { x: 0, y: 0, width: 0, height: 0 };
    const report: Motion = {
      name: motion.name,
      axis: motion.axis,
      run: { ...motionOf(full.frames, motion.axis, target), transitions: full.transitions },
      reduced: {
        ...motionOf(reduced.frames, motion.axis, target),
        transitions: reduced.transitions,
      },
    };
    const problems = motionProblems(report, {
      ...(motion.instant === undefined ? {} : { instant: motion.instant }),
      ...(motion.maxOvershootPx === undefined ? {} : { maxOvershootPx: motion.maxOvershootPx }),
      ...(motion.minDurationMs === undefined ? {} : { minDurationMs: motion.minDurationMs }),
      ...(motion.maxDurationMs === undefined ? {} : { maxDurationMs: motion.maxDurationMs }),
    });
    if (problems.length > 0) {
      throw new Error(`${problems.join(' ')} Numbers: ${JSON.stringify(report)}`);
    }
    return report;
  } finally {
    await page.emulateMedia({ reducedMotion: null });
  }
}

/**
 * Presses and holds the centre of `element`, as a press feedback. The undo
 * moves the pointer off before it lets go, so the press activates nothing.
 */
export function pressOf(page: Page, element: Locator): Pick<MotionCase, 'interaction' | 'undo'> {
  return {
    interaction: async () => {
      const box = await element.boundingBox();
      if (box === null) {
        throw new Error('The element to press is not visible.');
      }
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
    },
    undo: async () => {
      await page.mouse.move(0, 0);
      await page.mouse.up();
    },
  };
}
