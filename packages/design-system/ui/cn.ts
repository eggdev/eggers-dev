import { clsx } from 'clsx';
import type { ClassValue } from 'clsx';
import { Platform } from 'react-native';
import type { GestureResponderEvent } from 'react-native';
import { extendTailwindMerge } from 'tailwind-merge';

// The scales of ui/theme.css that Tailwind does not ship. Without them, a text
// size such as `text-label` would count as a text color, and a later color
// would remove it.
const merge = extendTailwindMerge({
  extend: {
    theme: {
      text: ['micro', 'caption', 'label', 'body', 'title', 'heading'],
      radius: ['control', 'surface', 'pill'],
      shadow: ['raised', 'focus'],
    },
  },
});

/** Joins class names. A later Tailwind class replaces an earlier one that conflicts. */
export function cn(...inputs: Array<ClassValue>) {
  return merge(clsx(inputs));
}

/*
 * How a control responds on the web: its focus ring, its hover and press
 * feedback, and its press when the router's link wraps it. They live here,
 * beside `cn`, so a screen loads no extra module for them.
 */
/**
 * The focus ring of a control on the web: a 2 px line in the `focus` role,
 * 2 px outside the control. It shows for keyboard focus only, and nothing
 * removes it. Native draws the focus of its platform.
 */
export const focusRing = Platform.select({
  web: 'outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-focus',
});

/**
 * The same ring, 2 px inside the control. A row that fills the width of a
 * panel uses it, because the panel clips what falls outside its edge.
 */
export const focusRingInset = Platform.select({
  web: 'outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-focus',
});

/**
 * Hover and press feedback that a touch screen does not keep after a tap.
 * Tailwind's `hover:` already waits for a pointer that can hover. A control
 * tweens only the properties that `transition-control` names.
 */
export const pressable = Platform.select({
  web: 'cursor-pointer select-none transition-control duration-(--speed-quick) ease-out',
});

/** A press handler, as the router's link and React Native both call it. */
type Handler = (event: GestureResponderEvent) => void;

/**
 * The props of a part that the router's link wraps with `asChild`. The link
 * gives the part `href` and an `onClick` that navigates in the app. React
 * Native Web's `Pressable` sets its own click handler, which drops that
 * `onClick`, so the browser would load the whole page. `pressOf` runs the
 * link's handler from the press instead.
 */
export type LinkableProps = {
  readonly href?: string;
  readonly onClick?: Handler;
  readonly onPress?: Handler | null;
};

export function pressOf({ onClick, onPress }: LinkableProps): Handler {
  return (event) => {
    onClick?.(event);
    onPress?.(event);
  };
}
