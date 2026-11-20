import { Platform } from 'react-native';

/**
 * The picker of a design proposal prototype: a floating dark pill that
 * switches between the directions. It is harness chrome, not part of a
 * design, so its markup, styles and keys follow the emil-prototype skill's
 * PICKER.md word for word, with raw values and not the project's tokens. It
 * renders on the web only, in development builds, through a proposal route.
 *
 * The keys: 1 to N pick a direction, the arrow keys step through them, and R
 * mounts the current one again. Keys typed into a field, or with a modifier,
 * are left alone.
 */

const css = `
.proto-picker {
  position: fixed;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 2147483647;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 4px;
  border-radius: 999px;
  background: rgba(10, 10, 10, 0.82);
  -webkit-backdrop-filter: blur(12px) saturate(1.4);
  backdrop-filter: blur(12px) saturate(1.4);
  box-shadow:
    0 0 0 1px rgba(255, 255, 255, 0.08) inset,
    0 8px 24px rgba(0, 0, 0, 0.24),
    0 2px 6px rgba(0, 0, 0, 0.12);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  font-size: 13px;
  line-height: 1;
  -webkit-font-smoothing: antialiased;
  user-select: none;
  -webkit-user-select: none;
}

.proto-picker-highlight {
  position: absolute;
  top: 4px;
  left: 0;
  height: 28px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  will-change: transform;
}

/* The slide is enabled only after first paint (data-ready), so load doesn't animate. */
.proto-picker[data-ready] .proto-picker-highlight {
  transition:
    transform 250ms cubic-bezier(0.23, 1, 0.32, 1),
    width 250ms cubic-bezier(0.23, 1, 0.32, 1);
}

@media (prefers-reduced-motion: reduce) {
  .proto-picker[data-ready] .proto-picker-highlight { transition: none; }
}

.proto-picker-item {
  position: relative; /* sits above the highlight */
  display: flex;
  align-items: center;
  height: 28px;
  padding: 0 12px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: rgba(255, 255, 255, 0.55);
  font: inherit;
  cursor: pointer;
  transition: color 150ms ease-out;
}

.proto-picker-item:hover {
  color: rgba(255, 255, 255, 0.85);
}

.proto-picker-item:active {
  transform: scale(0.97);
}

.proto-picker-item:focus-visible {
  outline: 2px solid rgba(255, 255, 255, 0.4);
  outline-offset: 2px;
}

.proto-picker-item[data-active] {
  color: #fff;
}

.proto-picker-divider {
  width: 1px;
  height: 16px;
  margin: 0 4px;
  background: rgba(255, 255, 255, 0.12);
}

.proto-picker-replay {
  padding: 0 10px;
  font-size: 14px;
}

.proto-picker[data-position="top"] {
  bottom: auto;
  top: 24px;
}
`;

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (/^(?:INPUT|TEXTAREA|SELECT)$/u.test(target.tagName) || target.isContentEditable);

/**
 * Places the highlight under the active item and listens for the keys. The
 * returned function stops both.
 */
function wirePicker(
  nav: HTMLElement | null,
  {
    active,
    count,
    onSelect,
    onReplay,
  }: {
    readonly active: number;
    readonly count: number;
    readonly onSelect: (index: number) => void;
    readonly onReplay: () => void;
  },
) {
  const highlight = nav?.querySelector<HTMLElement>('.proto-picker-highlight');
  if (!nav || !highlight) {
    return;
  }
  const items = [
    ...nav.querySelectorAll<HTMLElement>('.proto-picker-item:not(.proto-picker-replay)'),
  ];
  const move = () => {
    const item = items[active];
    highlight.style.width = `${item.offsetWidth}px`;
    highlight.style.transform = `translateX(${item.offsetLeft}px)`;
  };
  move();
  const observer = new ResizeObserver(move);
  observer.observe(nav);
  // The slide starts after the first paint, so the load does not animate.
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(() => {
      nav.dataset.ready = '';
    });
  });
  const onKey = (event: KeyboardEvent) => {
    if (isTyping(event.target) || event.metaKey || event.ctrlKey || event.altKey) {
      return;
    }
    const number = Math.trunc(Number(event.key));
    if (number >= 1 && number <= count) {
      onSelect(number - 1);
    } else if (event.key === 'ArrowRight') {
      onSelect((active + 1) % count);
    } else if (event.key === 'ArrowLeft') {
      onSelect((active - 1 + count) % count);
    } else if (event.key === 'r' || event.key === 'R') {
      onReplay();
    }
  };
  document.addEventListener('keydown', onKey);
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    document.removeEventListener('keydown', onKey);
  };
}

export function ProposalPicker({
  names,
  active,
  onSelect,
  onReplay,
  position,
}: {
  readonly names: ReadonlyArray<string>;
  readonly active: number;
  readonly onSelect: (index: number) => void;
  /** Mounts the current direction again, so its entrance runs again. */
  readonly onReplay: () => void;
  /** `top` keeps the picker off a direction that fills the bottom centre. */
  readonly position?: 'top';
}) {
  if (Platform.OS !== 'web') {
    return null;
  }

  // The ref runs again when the active item changes.
  const wire = (nav: HTMLElement | null) =>
    wirePicker(nav, { active, count: names.length, onSelect, onReplay });

  return (
    <>
      <style>{css}</style>
      <nav
        ref={wire}
        className="proto-picker"
        aria-label="Prototype variants"
        data-position={position}
      >
        <span className="proto-picker-highlight" aria-hidden="true" />
        {names.map((name, index) => (
          <button
            key={name}
            type="button"
            className="proto-picker-item"
            data-active={index === active ? '' : undefined}
            aria-current={index === active ? 'true' : undefined}
            onClick={() => onSelect(index)}
          >
            {name}
          </button>
        ))}
      </nav>
    </>
  );
}
