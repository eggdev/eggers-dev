import { cn, focusRing, pressable } from '@repo/design-system/ui/cn';
import type { KeyboardEvent, ReactNode } from 'react';
import { useId, useRef } from 'react';
import { View } from 'react-native';

/** One tab: the value it stands for, its label, and the panel it shows. */
export type Tab = { readonly value: string; readonly label: string; readonly panel: ReactNode };

/** The keys that move between tabs, as a step from the current tab or an end. */
const moves: Record<string, (index: number, count: number) => number> = {
  ArrowRight: (index, count) => (index + 1) % count,
  ArrowLeft: (index, count) => (index - 1 + count) % count,
  Home: () => 0,
  End: (_index, count) => count - 1,
};

/**
 * Views of one thing that share a place, such as the parts of a project. The
 * tabs sit in a row over the panel of the selected one. On the web the row is
 * a `tablist`: Tab reaches the selected tab only, the arrow keys, Home and End
 * move to another tab and select it, and each panel names its tab. A tab is
 * 36 px with a mouse and 44 px on a touch screen; on a phone the tabs share
 * the width. The selected tab takes the full text color and an accent line,
 * never a heavier weight, so its label does not move. Each panel stays
 * mounted while hidden, so what the person typed in it stays. The native
 * file draws the same row.
 */
export function Tabs({
  label,
  value,
  onValueChange,
  tabs,
  className,
}: {
  /** The name of the row of tabs, such as "Parts of the project". */
  readonly label: string;
  readonly value: string;
  readonly onValueChange: (value: string) => void;
  readonly tabs: ReadonlyArray<Tab>;
  readonly className?: string;
}) {
  const id = useId();
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const move = moves[event.key];
    const index = tabs.findIndex((tab) => tab.value === value);
    const next = move ? tabs[move(index, tabs.length)] : undefined;
    if (next) {
      event.preventDefault();
      onValueChange(next.value);
      buttons.current.get(next.value)?.focus();
    }
  };
  return (
    <View className={cn('gap-6', className)}>
      <div role="tablist" aria-label={label} className="flex border-b border-line">
        {tabs.map((tab) => {
          const selected = tab.value === value;
          return (
            <button
              key={tab.value}
              ref={(node) => {
                if (node) {
                  buttons.current.set(tab.value, node);
                } else {
                  buttons.current.delete(tab.value);
                }
              }}
              id={`${id}-tab-${tab.value}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`${id}-panel-${tab.value}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onValueChange(tab.value)}
              onKeyDown={onKeyDown}
              className={cn(
                '-mb-px flex h-9 flex-1 items-center justify-center rounded-t-control border-b-2 px-4 font-sans text-label font-medium pointer-coarse:h-11 desktop:flex-none',
                selected
                  ? 'border-accent text-fg'
                  : 'border-transparent text-fg-muted hover:text-fg active:bg-press',
                pressable,
                focusRing,
              )}
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.value}
          id={`${id}-panel-${tab.value}`}
          role="tabpanel"
          aria-labelledby={`${id}-tab-${tab.value}`}
          hidden={tab.value !== value}
        >
          {tab.panel}
        </div>
      ))}
    </View>
  );
}
