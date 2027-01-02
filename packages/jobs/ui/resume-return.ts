import { Effect, Queue, Schema, Stream } from 'effect';
import { Component, Mount } from 'effect/ui';

export const lineDraft = Schema.Struct({
  index: Schema.Int,
  text: Schema.String,
  original: Schema.String,
  updatedAt: Schema.String,
  factIds: Schema.Array(Schema.String),
  submitted: Schema.Boolean,
});
export const focus = Mount.make(
  'ResumeEditorFocus',
  { args: { active: Schema.Boolean } },
  (node: unknown, { active }) =>
    Effect.sync(() => {
      if (active && node instanceof HTMLElement) {
        node.focus();
      }
      return Component.noop;
    }),
);

const saved = Schema.Struct({ id: Schema.String, draft: lineDraft, scroll: Schema.Number });
// Only the history entry that followed a citation may restore this draft.
// The URL carries the source ID, never any of the owner's work in progress.
export const navigation = Mount.makeStream(
  'ResumeCitationReturn',
  { args: { id: Schema.String, draft: Schema.NullOr(lineDraft) } },
  (node: unknown, initial, changes) =>
    Stream.callback<{ draft: typeof lineDraft.Type } | { online: boolean }>((queue) =>
      Effect.gen(function* () {
        if (!(node instanceof HTMLElement)) {
          return;
        }
        const win = node.ownerDocument.defaultView;
        if (!win) {
          return;
        }
        const { history } = win;
        const prior: unknown = history.state?.resumeEditor;
        if (Schema.is(saved)(prior) && prior.id === initial.id) {
          Queue.offerUnsafe(queue, { draft: prior.draft });
          win.requestAnimationFrame(() => win.scrollTo(0, prior.scroll));
          history.replaceState({ ...history.state, resumeEditor: null }, '');
        }
        let current = initial;
        const store = (event: MouseEvent) => {
          if (
            !current.draft ||
            current.draft.submitted ||
            !(event.target instanceof Element) ||
            !event.target.closest('a[href*="from="]')
          ) {
            return;
          }
          history.replaceState(
            { ...history.state, resumeEditor: { ...current, scroll: win.scrollY } },
            '',
          );
        };
        const online = () => Queue.offerUnsafe(queue, { online: win.navigator.onLine });
        online();
        win.addEventListener('online', online);
        win.addEventListener('offline', online);
        node.addEventListener('click', store, true);
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            node.removeEventListener('click', store, true);
            win.removeEventListener('online', online);
            win.removeEventListener('offline', online);
          }),
        );
        yield* Stream.runForEach(changes, (args) =>
          Effect.sync(() => {
            current = args;
          }),
        ).pipe(Effect.forkScoped);
      }),
    ),
);

export const reveal = Mount.make(
  'ResumeCitationFocus',
  { args: { id: Schema.String } },
  (node: unknown, { id }) =>
    Effect.sync(() => {
      if (
        node instanceof HTMLElement &&
        node.ownerDocument.location.hash === `#${encodeURIComponent(id)}`
      ) {
        const target = node.ownerDocument.querySelector<HTMLElement>(`#${CSS.escape(id)}`) ?? node;
        target.focus();
        target.scrollIntoView({ block: 'center' });
      }
      return Component.noop;
    }),
);
