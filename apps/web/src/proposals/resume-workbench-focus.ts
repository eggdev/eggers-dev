import { Effect, Queue, Schema, Stream } from 'effect';
import { Component, Mount } from 'effect/ui';

import * as S from '@/src/proposals/resume-workbench-schema';

function revealElementInViewport(node: HTMLElement): void {
  if (!node.isConnected) {
    return;
  }
  const doc = node.ownerDocument;
  const viewH = doc.documentElement.clientHeight;
  const rect = node.getBoundingClientRect();
  if (rect.top >= 16 && rect.bottom <= viewH - 16) {
    return;
  }
  node.scrollIntoView({ block: 'nearest' });
  const after = node.getBoundingClientRect();
  const win = doc.defaultView;
  if (!win) {
    return;
  }
  if (after.top < 16) {
    win.scrollBy({ top: after.top - 20 });
  } else if (after.bottom > viewH - 16) {
    win.scrollBy({ top: after.bottom - (viewH - 20) });
  }
}

/**
 * Moves keyboard focus to a newly mounted editor textarea, reordered priority picker,
 * or restored row trigger whenever `active` is true for a user-initiated `seq > 0`
 * transition, scrolling the target fully into view after layout or select popup close.
 */
export const focusTargetMount = Mount.make(
  'ResumeWorkbenchFocusTarget',
  { args: { active: Schema.Boolean, seq: Schema.Number } },
  (node: unknown, initial, changes) =>
    Effect.gen(function* () {
      let frame = 0;
      const timers: ReturnType<typeof setTimeout>[] = [];
      const clearPending = () => {
        cancelAnimationFrame(frame);
        while (timers.length > 0) {
          const t = timers.pop();
          if (t !== undefined) {
            clearTimeout(t);
          }
        }
      };
      const needsExplicitRing =
        node instanceof HTMLElement &&
        (node instanceof HTMLTextAreaElement ||
          node.getAttribute('role') === 'combobox' ||
          node.hasAttribute('aria-haspopup') ||
          node.getAttribute('tabindex') === '-1');
      const syncFieldRing = () => {
        if (!(node instanceof HTMLElement) || !needsExplicitRing) {
          return;
        }
        if (node.ownerDocument.activeElement === node) {
          node.style.outline = '2px solid var(--focus)';
          node.style.outlineOffset = '2px';
        } else {
          node.style.outline = '';
          node.style.outlineOffset = '';
        }
      };
      if (node instanceof HTMLElement && needsExplicitRing) {
        node.addEventListener('focus', syncFieldRing);
        node.addEventListener('blur', syncFieldRing);
        syncFieldRing();
      }
      const run = (active: boolean, seq: number) => {
        if (!active || seq <= 0 || !(node instanceof HTMLElement)) {
          return;
        }
        clearPending();
        const doc = node.ownerDocument;
        const focusAndReveal = () => {
          if (!node.isConnected) {
            return;
          }
          node.focus({ preventScroll: true });
          revealElementInViewport(node);
        };
        const enclosingDrawer = node.closest('[data-vaul-drawer]');
        const hadClosingDrawer =
          enclosingDrawer === null && doc.querySelector('[data-vaul-drawer]') !== null;
        frame = requestAnimationFrame(focusAndReveal);
        const recheckAfterSettle = () => {
          if (!node.isConnected) {
            return;
          }
          const cur = doc.activeElement;
          if (cur === node) {
            revealElementInViewport(node);
            return;
          }
          const droppedToBody =
            enclosingDrawer === null &&
            (cur === null || cur === doc.body) &&
            doc.querySelector('[data-state="open"] [role="listbox"]') === null;
          if (droppedToBody) {
            focusAndReveal();
          }
        };
        timers.push(setTimeout(recheckAfterSettle, 80), setTimeout(recheckAfterSettle, 200));
        if (enclosingDrawer !== null) {
          const reclaimInsideDrawer = () => {
            if (!node.isConnected) {
              return;
            }
            const cur = doc.activeElement;
            const stolenByDrawerOpen =
              cur === null ||
              cur === doc.body ||
              cur === enclosingDrawer ||
              (cur instanceof HTMLElement &&
                enclosingDrawer.contains(cur) &&
                (cur.textContent?.trim() === 'Close' ||
                  cur.getAttribute('aria-label') === 'Close'));
            if (stolenByDrawerOpen) {
              node.scrollIntoView({ block: 'nearest' });
              focusAndReveal();
            }
          };
          for (const delay of [40, 140, 280] as const) {
            timers.push(setTimeout(reclaimInsideDrawer, delay));
          }
        }
        if (hadClosingDrawer) {
          timers.push(
            setTimeout(() => {
              const cur = doc.activeElement;
              const lostToDrawerClose =
                cur === null ||
                cur === doc.body ||
                (cur instanceof HTMLElement &&
                  (cur.textContent?.includes('Bank & priority') ?? false));
              if (node.isConnected && lostToDrawerClose) {
                focusAndReveal();
              }
            }, 180),
          );
        }
      };
      run(initial.active, initial.seq);
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          clearPending();
          if (node instanceof HTMLElement && needsExplicitRing) {
            node.removeEventListener('focus', syncFieldRing);
            node.removeEventListener('blur', syncFieldRing);
          }
        }),
      );
      yield* Stream.runForEach(changes, (next) => Effect.sync(() => run(next.active, next.seq)));
      return Component.noop;
    }).pipe(Effect.scoped),
);

/**
 * Keeps horizontal overflow contained inside a 1024px desktop frame wrapper
 * whenever the parent container is narrower than 1024px (e.g. 390px or 900px),
 * and switches to `overflow: visible` once the full 1024px frame fits.
 */
export const responsiveDesktopScroller = Mount.make(
  'ResumeWorkbenchDesktopScroller',
  { args: { minWidthPx: Schema.Number } },
  (node: unknown, initial, changes) =>
    Effect.gen(function* () {
      if (!(node instanceof HTMLElement)) {
        return Component.noop;
      }
      const docEl = node.ownerDocument.documentElement;
      const win = node.ownerDocument.defaultView;
      const sync = () => {
        const docWidth = docEl.clientWidth;
        const parentWidth = node.parentElement?.clientWidth ?? docWidth;
        const availableWidth = Math.min(parentWidth, docWidth);
        if (availableWidth < initial.minWidthPx) {
          node.style.overflowX = 'auto';
          node.style.overflowY = 'hidden';
        } else {
          node.style.overflowX = 'visible';
          node.style.overflowY = 'visible';
        }
      };
      sync();
      const frame = requestAnimationFrame(sync);
      const observer = new ResizeObserver(sync);
      observer.observe(docEl);
      if (node.parentElement && node.parentElement !== docEl) {
        observer.observe(node.parentElement);
      }
      win?.addEventListener('resize', sync);
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => {
          cancelAnimationFrame(frame);
          win?.removeEventListener('resize', sync);
          observer.disconnect();
        }),
      );
      yield* Stream.runDrain(changes);
      return Component.noop;
    }).pipe(Effect.scoped),
);

/**
 * Transitions `regenPhase` from `'verifying'` to `'ready'` after 320ms (< 400ms
 * Doherty threshold), enabling `Replace current lines` alongside the previewed lines.
 */
export const regenVerifyTimerMount = Mount.makeStream(
  'ResumeWorkbenchRegenVerifyTimer',
  { args: {} },
  () =>
    Stream.callback<typeof S.FrameMessage.Type>((queue) =>
      Effect.gen(function* () {
        const timer = setTimeout(() => {
          Queue.offerUnsafe(queue, S.FrameMessage.CompleteRegenVerification());
        }, 320);
        yield* Effect.addFinalizer(() => Effect.sync(() => clearTimeout(timer)));
        return yield* Effect.never;
      }),
    ),
);
