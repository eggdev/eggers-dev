import { cn } from '@repo/design-system/ui/cn';
import { TextField } from '@repo/design-system/ui/text-field';
import type { ComponentProps } from 'react';
import { useId, useRef, useState } from 'react';
import { View } from 'react-native';

/** One choice of a combobox: its value, the words it shows, and a quiet detail after them. */
export type ComboboxOption = {
  readonly value: string;
  readonly label: string;
  readonly detail?: string;
};

type FieldProps = Omit<
  ComponentProps<typeof TextField>,
  | 'value'
  | 'onChangeText'
  | 'onSubmit'
  | 'onKeyPress'
  | 'onFocus'
  | 'onBlur'
  | 'multiline'
  | 'variant'
>;

/** The space between the field and its list, in px. */
const gap = 4;

/**
 * A text field that offers choices as the person types, as an address search
 * does. The choices open in a list under the field, in the browser's top
 * layer, so the list covers what follows whatever the stacking of the page,
 * and nothing below moves. It follows the field as the page scrolls, and
 * scrolls itself past eight rows. The first choice is the
 * active one: the up and down keys move it, Enter picks it, and Escape closes
 * the list. With no choice to pick, Enter calls `onSubmit` with the text as
 * typed. The list closes when the field loses the focus. A press on a choice
 * picks it and keeps the focus in the field, so the person can type the next
 * one. The
 * native file shows the same choices as a short list under the field.
 */
export function Combobox({
  value,
  onChangeText,
  options,
  onChoose,
  onSubmit,
  ...field
}: FieldProps & {
  readonly value: string;
  readonly onChangeText: (text: string) => void;
  readonly options: ReadonlyArray<ComboboxOption>;
  readonly onChoose: (option: ComboboxOption) => void;
  readonly onSubmit?: () => void;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const optionId = (index: number) => `${id}-option-${index}`;
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [active, setActive] = useState(0);
  // A line under the field that the list measures to sit under it.
  const anchor = useRef<HTMLDivElement>(null);
  const open = focused && !dismissed && options.length > 0;
  const current = open ? Math.min(active, options.length - 1) : -1;
  // Each render places the open list under the field, and a scroll or a resize places it again.
  const showList = (list: HTMLDivElement | null) => {
    const place = () => {
      const under = anchor.current?.getBoundingClientRect();
      if (list && under) {
        list.style.top = `${under.bottom + gap}px`;
        list.style.left = `${under.left}px`;
        list.style.width = `${under.width}px`;
      }
    };
    if (!list) {
      return;
    }
    place();
    if (!list.matches(':popover-open')) {
      list.showPopover();
    }
    globalThis.addEventListener('scroll', place, true);
    globalThis.addEventListener('resize', place);
    return () => {
      globalThis.removeEventListener('scroll', place, true);
      globalThis.removeEventListener('resize', place);
    };
  };
  const choose = (option: ComboboxOption) => {
    setActive(0);
    onChoose(option);
  };
  return (
    <View>
      <TextField
        {...field}
        role="combobox"
        aria-autocomplete="list"
        aria-controls={listId}
        aria-activedescendant={current >= 0 ? optionId(current) : undefined}
        aria-expanded={open}
        value={value}
        onChangeText={(text) => {
          setActive(0);
          setDismissed(false);
          onChangeText(text);
        }}
        onFocus={() => {
          setFocused(true);
          setDismissed(false);
        }}
        onBlur={() => setFocused(false)}
        onKeyPress={(event) => {
          const { key } = event.nativeEvent;
          if ((key === 'ArrowDown' || key === 'ArrowUp') && options.length > 0) {
            event.preventDefault();
            if (open) {
              const step = key === 'ArrowDown' ? 1 : -1;
              setActive((current + step + options.length) % options.length);
            } else {
              setDismissed(false);
            }
          } else if (key === 'Escape' && open) {
            event.preventDefault();
            setDismissed(true);
          }
        }}
        onSubmit={() => {
          const option = options[current];
          if (option) {
            choose(option);
          } else {
            onSubmit?.();
          }
        }}
      />
      <div ref={anchor} aria-hidden />
      {open ? (
        <div
          ref={showList}
          id={listId}
          popover="manual"
          role="listbox"
          aria-label={field.label}
          className="fixed inset-auto m-0 max-h-80 overflow-y-auto overscroll-contain rounded-surface border border-line bg-surface p-1 text-fg shadow-raised"
        >
          {options.map((option, index) => (
            <div
              key={option.value}
              id={optionId(index)}
              role="option"
              aria-selected={index === current}
              tabIndex={-1}
              // The press picks on the way down, and keeps the focus in the field.
              onMouseDown={(event) => {
                event.preventDefault();
                choose(option);
              }}
              onMouseMove={() => setActive(index)}
              className={cn(
                'flex min-h-9 cursor-pointer items-center gap-3 rounded-control px-2.5 font-sans text-label text-fg select-none pointer-coarse:min-h-11',
                index === current ? 'bg-hover' : undefined,
              )}
            >
              <span className="min-w-0 flex-1 truncate font-medium">{option.label}</span>
              {option.detail ? (
                <span className="shrink-0 text-caption text-fg-subtle">{option.detail}</span>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </View>
  );
}
