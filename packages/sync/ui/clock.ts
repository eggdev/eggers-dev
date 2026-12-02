import { useEffect, useState } from 'react';

/** How often the display clock ticks. */
const tick = 60_000;

/**
 * The time now, in milliseconds, for what a screen shows: an age such as
 * "Posted 5h ago", or whether a date has passed. It reads the clock again
 * each minute, so the screen stays true while it is open. A local change
 * never reads it: a command stamps its own time with a `now` field, so the
 * client and the server agree on it.
 */
export function useDisplayClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), tick);
    return () => clearInterval(timer);
  }, []);
  return now;
}
