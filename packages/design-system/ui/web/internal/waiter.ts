import { Effect } from 'effect';

/** A wait that a new one replaces, run on the effect clock. */
export type Waiter = {
  readonly start: (ms: number, action: () => void) => void;
  readonly cancel: () => void;
};

/** A wait that a new one replaces, as `clearTimeout` and `setTimeout` pair up, run on the effect clock. */
export function waiter(
  fork: (effect: Effect.Effect<void>, options: { signal: AbortSignal }) => unknown,
): Waiter {
  let pending: AbortController | undefined;
  const cancel = () => {
    pending?.abort();
    pending = undefined;
  };
  return {
    start: (ms: number, action: () => void) => {
      cancel();
      pending = new AbortController();
      fork(Effect.sleep(ms).pipe(Effect.andThen(Effect.sync(action))), { signal: pending.signal });
    },
    cancel,
  };
}
