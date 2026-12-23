import { Effect, Queue, Schema, Stream } from 'effect';
import { Mount } from 'effect/ui';

/**
 * Observes a sentinel element and emits each cursor token at most once while
 * enabled and intersecting, re-firing automatically when a new token arrives
 * while the sentinel stays in view.
 */
export const infiniteSentinel = Mount.makeStream(
  'StudioInfiniteSentinel',
  { args: { enabled: Schema.Boolean, token: Schema.String } },
  (node: unknown, args, changes) =>
    Stream.callback<string>((queue) =>
      Effect.gen(function* () {
        if (
          typeof Element === 'undefined' ||
          !(node instanceof Element) ||
          typeof IntersectionObserver === 'undefined'
        ) {
          return;
        }
        let current = args;
        let isIntersecting = false;
        let lastIssuedToken: string | null = null;

        const maybeIssue = () => {
          if (!isIntersecting || !current.enabled || current.token === '') {
            return;
          }
          if (lastIssuedToken === current.token) {
            return;
          }
          lastIssuedToken = current.token;
          Queue.offerUnsafe(queue, current.token);
        };

        const observer = new IntersectionObserver(
          (entries) => {
            const entry = entries.at(-1);
            if (entry === undefined) {
              return;
            }
            ({ isIntersecting } = entry);
            maybeIssue();
          },
          { rootMargin: '80px 0px', threshold: 0 },
        );

        observer.observe(node);
        yield* Effect.addFinalizer(() => Effect.sync(() => observer.disconnect()));

        yield* Stream.runForEach(changes, (next) =>
          Effect.sync(() => {
            current = next;
            if (current.enabled && current.token !== '' && lastIssuedToken !== current.token) {
              observer.unobserve(node);
              observer.observe(node);
            }
          }),
        ).pipe(Effect.forkScoped);
      }),
    ),
);
