import * as Motion from '@repo/design-system/ui/motion';
import { Effect, Queue, Schema, Stream } from 'effect';
import { Mount } from 'effect/ui';

import * as S from '@/src/proposals/resume-workbench-schema';

type Sample = {
  readonly y: number;
  readonly t: number;
};

function currentPanelOffsetPx(panel: HTMLElement, win: Window): number {
  const inlineMatch = /translateY\(([-\d.]+)px\)/u.exec(panel.style.transform);
  const computed = win.getComputedStyle(panel).transform;
  if (computed && computed !== 'none') {
    const matrix = new DOMMatrixReadOnly(computed);
    if (Number.isFinite(matrix.m42) && Math.abs(matrix.m42) > 0.01) {
      return matrix.m42;
    }
  }
  return inlineMatch?.[1] ? Number(inlineMatch[1]) : 0;
}

function computeRecentVelocityPxPerSec(
  samples: ReadonlyArray<Sample>,
  endY: number,
  endT: number,
): number {
  const full: Sample[] = [...samples, { y: endY, t: endT }];
  const recent = full.filter((s) => endT - s.t <= 100);
  if (recent.length < 2) {
    return 0;
  }
  const first = recent[0];
  const last = recent.at(-1);
  if (!first || !last) {
    return 0;
  }
  if (last.y !== first.y || last.t > first.t) {
    const dt = Math.max(0.5, last.t - first.t);
    return ((last.y - first.y) / dt) * 1000;
  }
  return 0;
}

function suppressSameTurnClick(panel: HTMLElement, parentSignal: AbortSignal): void {
  const clickAbort = new AbortController();
  const stop = () => clickAbort.abort();
  parentSignal.addEventListener('abort', stop, { once: true });
  panel.addEventListener(
    'click',
    (clickEvent) => {
      clickEvent.preventDefault();
      clickEvent.stopImmediatePropagation();
      stop();
    },
    { capture: true, signal: clickAbort.signal },
  );
  setTimeout(stop, 0);
}

type ActiveAnimationHandle = {
  readonly kind: 'exit' | 'return';
  readonly cancel: () => void;
};

function animatePanelTo(
  panel: HTMLElement,
  win: Window,
  fromPx: number,
  toPx: number,
  durationMs: number,
  easing: string,
  keepPinnedAtTarget: boolean,
  onSettled: () => void,
): ActiveAnimationHandle | undefined {
  const targetTransform = `translateY(${toPx}px)`;
  let cancelled = false;
  let applying = false;
  const enforceStyle = () => {
    if (applying) {
      return;
    }
    applying = true;
    panel.style.transitionDuration = '0s';
    panel.style.transform = targetTransform;
    applying = false;
  };
  const guard = new MutationObserver(() => {
    if (
      !cancelled &&
      (panel.style.transform !== targetTransform || panel.style.transitionDuration !== '0s')
    ) {
      enforceStyle();
    }
  });
  guard.observe(panel, { attributes: true, attributeFilter: ['style'] });
  enforceStyle();

  const reduced = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const effectiveDuration = reduced ? 0 : durationMs;
  const anim =
    effectiveDuration > 0
      ? panel.animate([{ transform: `translateY(${fromPx}px)` }, { transform: targetTransform }], {
          duration: effectiveDuration,
          easing,
          fill: 'forwards',
        })
      : undefined;

  const finish = () => {
    if (cancelled) {
      return;
    }
    if (!keepPinnedAtTarget) {
      cancelled = true;
      guard.disconnect();
      anim?.cancel();
      panel.style.transform = 'translateY(0px)';
      panel.style.transitionDuration = '';
    }
    onSettled();
  };

  if (anim) {
    anim.addEventListener('finish', finish, { once: true });
    return {
      kind: keepPinnedAtTarget ? 'exit' : 'return',
      cancel: () => {
        if (cancelled) {
          return;
        }
        cancelled = true;
        guard.disconnect();
        anim.cancel();
      },
    };
  }

  finish();
  return undefined;
}

/**
 * Enforces `docs/design/specimens/sheet-dismissal.yaml` on `WebDrawer.drawer`:
 * 1. Dynamically scales `closeThreshold = (120 - 0.5) / dimension` so slow pulls
 *    dismiss at 120 px regardless of drawer height.
 * 2. Computes release velocity from recent (`<= 100ms`) pointer samples so a hold
 *    before a `>= 650 px/s` flick still dismisses cleanly, while sub-650 px/s short
 *    pulls snap back without swallowing subsequent taps on `Close`.
 * 3. Keeps the sheet interactive during its monotonic downward exit so catching the
 *    moving grip/panel mid-flight reverses smoothly from its exact live offset.
 */
export const drawerPullThresholdMount = Mount.makeStream(
  'ResumeWorkbenchDrawerPullThreshold',
  { args: { targetPx: Schema.Number, minVelocityPxPerSec: Schema.Number } },
  (node: unknown, args) =>
    Stream.callback<typeof S.FrameMessage.Type>((queue) =>
      Effect.gen(function* () {
        if (!(node instanceof HTMLElement)) {
          return;
        }
        const panel = node.closest<HTMLElement>('[data-vaul-drawer]') ?? node;
        const doc = panel.ownerDocument;
        const win = doc.defaultView;
        if (!win) {
          return;
        }
        let lastSent = -1;
        let activeAnim: ActiveAnimationHandle | undefined;
        const measure = () => {
          const dimension = Math.min(panel.offsetHeight, win.innerHeight);
          if (dimension <= 0) {
            return;
          }
          const ratio = Math.min(0.9, Math.max(0.05, (args.targetPx - 0.5) / dimension));
          const rounded = Math.round(ratio * 10_000) / 10_000;
          if (rounded !== lastSent) {
            lastSent = rounded;
            Queue.offerUnsafe(queue, S.FrameMessage.SetDrawerThreshold({ threshold: rounded }));
          }
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(panel);

        const startExitFrom = (startOffsetPx: number, velocityPxPerSec: number) => {
          activeAnim?.cancel();
          const exitOffsetPx = Math.max(startOffsetPx + 48, panel.offsetHeight + 24);
          const remainingPx = Math.max(1, exitOffsetPx - startOffsetPx);
          const speed = Math.max(velocityPxPerSec, args.minVelocityPxPerSec);
          const durationMs = Math.min(240, Math.max(90, Math.round((remainingPx / speed) * 1000)));
          activeAnim = animatePanelTo(
            panel,
            win,
            startOffsetPx,
            exitOffsetPx,
            durationMs,
            Motion.springPresets.sheet.cssEasing,
            true,
            () => {
              activeAnim = undefined;
              Queue.offerUnsafe(queue, S.FrameMessage.ClosePhoneSheet());
            },
          );
        };

        const startReturnFrom = (startOffsetPx: number) => {
          activeAnim?.cancel();
          if (startOffsetPx <= 0.5) {
            panel.style.transform = 'translateY(0px)';
            panel.style.transitionDuration = '';
            activeAnim = undefined;
            return;
          }
          activeAnim = animatePanelTo(
            panel,
            win,
            startOffsetPx,
            0,
            Motion.springPresets.gestureReturn.settleDurationMs,
            Motion.springPresets.gestureReturn.cssEasing,
            false,
            () => {
              activeAnim = undefined;
            },
          );
        };

        const abort = new AbortController();
        let drag:
          | {
              readonly id: number;
              readonly startY: number;
              readonly caughtOffsetPx: number;
              readonly caughtMidFlight: boolean;
              readonly samples: Sample[];
              moved: boolean;
            }
          | undefined;

        panel.addEventListener(
          'pointerdown',
          (e) => {
            if (!e.isPrimary || e.button !== 0 || !(e.target instanceof Element)) {
              return;
            }
            if (
              !activeAnim &&
              e.target.closest('button,a,input,textarea,select,[contenteditable=true]')
            ) {
              return;
            }
            if (activeAnim) {
              const liveOffsetPx = Math.max(0, currentPanelOffsetPx(panel, win));
              activeAnim.cancel();
              activeAnim = undefined;
              panel.style.transitionDuration = '0s';
              panel.style.transform = `translateY(${liveOffsetPx}px)`;
              // Synthetic pointer events carry no active pointer id, so only
              // capture for trusted events; untrusted ones drag by clientY.
              if (e.isTrusted && panel.setPointerCapture) {
                panel.setPointerCapture(e.pointerId);
              }
              e.stopImmediatePropagation();
              drag = {
                id: e.pointerId,
                startY: e.clientY,
                caughtOffsetPx: liveOffsetPx,
                caughtMidFlight: true,
                samples: [{ y: e.clientY, t: e.timeStamp }],
                moved: false,
              };
              return;
            }
            drag = {
              id: e.pointerId,
              startY: e.clientY,
              caughtOffsetPx: 0,
              caughtMidFlight: false,
              samples: [{ y: e.clientY, t: e.timeStamp }],
              moved: false,
            };
          },
          { signal: abort.signal, capture: true },
        );

        doc.addEventListener(
          'pointermove',
          (e) => {
            if (!drag || e.pointerId !== drag.id) {
              return;
            }
            if (Math.abs(e.clientY - drag.startY) >= 2) {
              drag.moved = true;
            }
            drag.samples.push({ y: e.clientY, t: e.timeStamp });
            while (drag.samples.length > 2 && e.timeStamp - (drag.samples[0]?.t ?? 0) > 120) {
              drag.samples.shift();
            }
            if (drag.caughtMidFlight) {
              if (e.cancelable) {
                e.preventDefault();
              }
              e.stopImmediatePropagation();
              const nextOffset = Math.max(0, drag.caughtOffsetPx + (e.clientY - drag.startY));
              panel.style.transitionDuration = '0s';
              panel.style.transform = `translateY(${nextOffset}px)`;
            }
          },
          { signal: abort.signal, capture: true, passive: false },
        );

        doc.addEventListener(
          'pointerup',
          (e) => {
            if (!drag || e.pointerId !== drag.id) {
              return;
            }
            const current = drag;
            drag = undefined;
            const dy = e.clientY - current.startY;
            const recentVel = computeRecentVelocityPxPerSec(
              current.samples,
              e.clientY,
              e.timeStamp,
            );

            if (current.caughtMidFlight) {
              e.stopImmediatePropagation();
              suppressSameTurnClick(panel, abort.signal);
              const finalOffsetPx = Math.max(0, current.caughtOffsetPx + dy);
              const pulledUpward = dy < -10 || recentVel < -100;
              const stayOpen =
                pulledUpward ||
                (finalOffsetPx < args.targetPx && recentVel < args.minVelocityPxPerSec);
              if (stayOpen) {
                startReturnFrom(finalOffsetPx);
              } else {
                startExitFrom(finalOffsetPx, Math.max(0, recentVel));
              }
              return;
            }

            if (!current.moved) {
              return;
            }
            const renderedOffsetPx = currentPanelOffsetPx(panel, win);
            if (renderedOffsetPx <= 0 || dy <= 0) {
              return;
            }
            e.stopImmediatePropagation();
            doc.dispatchEvent(
              new PointerEvent('pointercancel', { pointerId: e.pointerId, bubbles: true }),
            );
            suppressSameTurnClick(panel, abort.signal);
            if (dy >= args.targetPx || recentVel >= args.minVelocityPxPerSec) {
              startExitFrom(renderedOffsetPx, Math.max(0, recentVel));
            } else {
              startReturnFrom(renderedOffsetPx);
            }
          },
          { signal: abort.signal, capture: true },
        );

        doc.addEventListener(
          'pointercancel',
          (e) => {
            if (drag && e.pointerId === drag.id) {
              const wasCaught = drag.caughtMidFlight;
              const offset = currentPanelOffsetPx(panel, win);
              drag = undefined;
              if (wasCaught) {
                startReturnFrom(Math.max(0, offset));
              }
            }
          },
          { signal: abort.signal },
        );

        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            activeAnim?.cancel();
            abort.abort();
            observer.disconnect();
          }),
        );
        return yield* Effect.never;
      }),
    ),
);
