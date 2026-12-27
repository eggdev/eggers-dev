import { Effect } from 'effect';
import { Component, Mount } from 'effect/ui';

const down = (event: MouseEvent) => {
  if (event.detail > 1 && !event.defaultPrevented) {
    event.preventDefault();
  }
};

export const preventDoubleSelection = Mount.make(
  'LabelPreventDoubleSelection',
  {},
  (node: unknown) =>
    Effect.gen(function* () {
      if (!(node instanceof HTMLElement)) {
        return Component.noop;
      }
      node.addEventListener('mousedown', down);
      yield* Effect.addFinalizer(() =>
        Effect.sync(() => node.removeEventListener('mousedown', down)),
      );
      return yield* Effect.never;
    }).pipe(Effect.scoped),
);
