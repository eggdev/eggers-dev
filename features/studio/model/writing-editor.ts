import * as Studio from '@features/studio/gate';
import * as Navigation from '@features/studio/model/bank-screen';
import * as Draft from '@features/studio/model/writing-read';
import type { Update } from '@repo/application/ui/update';
import * as Sync from '@repo/sync/ui/client';
import * as Http from '@repo/sync/ui/studio-http';
import * as Checks from '@repo/writing/contract/checks';
import * as Writing from '@repo/writing/contract/writing';
import { Effect, Option, Schema, Stream } from 'effect';
import { SecureRandom } from 'effect/crypto';
import { Command, Component, Router, Subscription, UiSchema } from 'effect/ui';

const textField = Schema.Literals([
  'title',
  'slug',
  'summary',
  'body',
  'searchTitle',
  'searchDescription',
  'previewImage',
]);
const intent = Schema.Literals(['save', 'publish', 'unpublish']);
const loadedPost = Schema.NullOr(Draft.postDetail);
const resultFields = { post: loadedPost, problem: Schema.String };
const writeFields = { ...resultFields, savedId: Schema.String, draftId: Schema.String };

export const Message = UiSchema.TaggedEnum({
  Loaded: { ...resultFields, status: Schema.String },
  RetryRead: {},
  Typed: { field: textField, value: Schema.String },
  ChangedIndexing: { value: Schema.Boolean },
  TogglePreview: {},
  Save: { intent },
  Finished: writeFields,
  Close: {},
  KeepEditing: {},
  Discard: {},
});

export const definition = {
  name: 'StudioWritingEditor',
  props: Schema.Struct({ postId: Schema.String }),
  model: Schema.Struct({
    post: loadedPost,
    draft: Draft.postDraft,
    draftId: Schema.String,
    loaded: Schema.Boolean,
    pending: Schema.Boolean,
    needsReload: Schema.Boolean,
    changed: Schema.Boolean,
    confirmingClose: Schema.Boolean,
    previewing: Schema.Boolean,
    problem: Schema.String,
    status: Schema.String,
    attempt: Schema.Int,
  }),
  message: Message,
};
const Editor = Component.define(definition);

const refusalText = {
  'slug-taken': 'Another post already uses this URL. Choose a different URL and try again.',
  'slug-locked': 'This post has a permanent URL. Restore the saved URL and try again.',
  'version-conflict': 'This post changed in another tab. Copy your edits before reopening it.',
  'invalid-value': 'Check the post title, summary, body, and URL before trying again.',
  'invalid-input': 'Check the required post fields and field lengths before trying again.',
  'not-found': 'This post is no longer available. Return to Writing and choose another post.',
  'invalid-state': 'This post cannot make that change. Reopen the post to check its status.',
} satisfies globalThis.Record<string, string>;

function issueOf(code: string) {
  return (
    Object.entries(refusalText).find(([key]) => code === key)?.[1] ??
    'Could not update the post. Check your connection and try again.'
  );
}

function writeResult(transactionId: string) {
  return Effect.flatMap(Sync.ClientSync, (pool) =>
    Sync.watchSnapshot(
      () => {
        const refusal = pool.lastRejection();
        return {
          pending: pool.isPending(transactionId),
          problem: refusal?.transactionId === transactionId ? issueOf(refusal.code) : '',
        };
      },
      (changed) => {
        const pending = pool.onPending(changed);
        const rejected = pool.watchRejection(changed);
        return () => {
          pending();
          rejected();
        };
      },
    ).pipe(
      Stream.filter(({ pending }) => !pending),
      Stream.runHead,
      Effect.map(Option.match({ onNone: () => '', onSome: ({ problem }) => problem })),
    ),
  );
}

const loadPost = (id: string) =>
  Draft.readPost(id).pipe(
    Effect.match({
      onSuccess: (post) => ({ post, problem: '' }),
      onFailure: (cause) => ({
        post: null,
        problem:
          cause.status === 404
            ? 'This post could not be found. Return to Writing to choose another post.'
            : 'Could not load the post. Check your connection and reload it.',
      }),
    }),
  );

type Intent = typeof intent.Type;

const submitPost = Effect.fn('Studio.Writing.submitPost')(function* (
  original: Draft.PostDetail | null,
  draft: Draft.PostDraft,
  action: Intent,
  draftId: string,
) {
  const id = original?.id ?? (draftId || SecureRandom.uuidV4Unsafe());
  const refused = (problem: string) => ({ post: null, problem, savedId: '', draftId: id });
  const expectedVersion = original?.version ?? 0;
  const slug =
    draft.slug ||
    (action === 'publish'
      ? Checks.normalizeSlug(draft.title).slice(0, 120).replace(/-$/u, '')
      : '');
  if (action === 'unpublish') {
    const problem = yield* Sync.runCommand(Writing.unpublishPost, { id, expectedVersion }).pipe(
      Effect.flatMap(writeResult),
    );
    return problem ? refused(problem) : { ...(yield* loadPost(id)), savedId: id, draftId: id };
  }
  if (action === 'publish' && !Checks.isComplete({ ...draft, slug })) {
    return refused('Add a title, summary, body, and post URL before publishing.');
  }
  if (action === 'publish' && !Checks.normalizeSlug(slug)) {
    return refused('Enter a post URL with letters or numbers before publishing.');
  }
  if (!Checks.validPreviewImage(draft.previewImage.trim())) {
    return refused('Enter a preview image URL that starts with https://.');
  }
  const problem = yield* Sync.runCommand(Writing.savePost, {
    ...draft,
    id,
    expectedVersion,
    slug,
  }).pipe(Effect.flatMap(writeResult));
  if (problem) {
    return refused(problem);
  }
  let publishProblem = '';
  if (action === 'publish') {
    // The acknowledged save advances exactly one revision. A newer row could
    // be someone else's edit and must never become this editor's publish target.
    publishProblem = yield* Sync.runCommand(Writing.publishPost, {
      id,
      expectedVersion: expectedVersion + 1,
    }).pipe(Effect.flatMap(writeResult));
  }
  const loaded = yield* loadPost(id);
  return { ...loaded, problem: publishProblem || loaded.problem, savedId: id, draftId: id };
});

const finishedStatus = (post: Draft.PostDetail | null) =>
  post?.status === 'published' ? 'Post is published.' : 'Draft saved.';

// Carry the acknowledged post across the first navigation to its durable route.
let arrival: { post: Draft.PostDetail; problem: string; status: string } | undefined;

class SavePost extends Command.Service<SavePost>()('writing/StudioSavePost', {
  args: {
    post: loadedPost,
    draft: Draft.postDraft,
    intent,
    newRoute: Schema.Boolean,
    draftId: Schema.String,
  },
  success: Schema.Struct(writeFields),
}) {
  static readonly layer = this.toLayer(
    Effect.all([Sync.ClientSync, Router.Router, Http.StudioHttp]).pipe(
      Effect.map(
        ([pool, router, http]) =>
          ({ post, draft, intent: action, newRoute, draftId }) =>
            Effect.gen(function* () {
              const result = yield* submitPost(post, draft, action, draftId);
              if (newRoute && result.savedId) {
                if (result.post) {
                  arrival = {
                    post: result.post,
                    problem: result.problem,
                    status: result.problem ? '' : finishedStatus(result.post),
                  };
                }
                yield* router.navigate(Studio.studioPaths.post(result.savedId), { replace: true });
              }
              return result;
            }).pipe(
              Effect.provideService(Sync.ClientSync, pool),
              Effect.provideService(Http.StudioHttp, http),
            ),
      ),
    ),
  );
}

export const layers = [SavePost.layer, Navigation.bankNavigateLayer];

const closePost = Navigation.BankNavigate.make({ href: Studio.studioPaths.writing }).pipe(
  Command.asNoop,
);

function loadEditor(id: string) {
  return Effect.suspend(() => {
    if (arrival?.post.id === id) {
      const saved = arrival;
      arrival = undefined;
      return Effect.succeed(Message.Loaded(saved));
    }
    return loadPost(id).pipe(Effect.map((result) => Message.Loaded({ ...result, status: '' })));
  });
}

export const logic = {
  init: Editor.init(({ props }) => {
    const saved = arrival?.post.id === props.postId ? arrival : undefined;
    return {
      post: saved?.post ?? null,
      draft: saved ? Draft.draftOf(saved.post) : Draft.newDraft,
      draftId: '',
      loaded: !props.postId || Boolean(saved),
      pending: false,
      needsReload: false,
      changed: false,
      confirmingClose: false,
      previewing: false,
      problem: saved?.problem ?? '',
      status: saved?.status ?? '',
      attempt: 0,
    };
  }),
  subscriptions: Editor.subscriptions(({ props, model }) =>
    props.postId
      ? [
          Subscription.make('writing-post', [props.postId, model.attempt], () =>
            Stream.fromEffect(loadEditor(props.postId)),
          ),
        ]
      : [],
  ),
  update: {
    Loaded: (
      $: Update<typeof Editor>,
      { post, problem, status }: typeof Message.cases.Loaded.Type,
    ) =>
      $.evolve({
        loaded: true,
        needsReload: false,
        changed: false,
        post,
        draft: post ? Draft.draftOf(post) : $.model.draft,
        problem,
        status,
      }),
    RetryRead: ($: Update<typeof Editor>) =>
      $.evolve({ loaded: false, attempt: $.model.attempt + 1, problem: '' }),
    Typed: ($: Update<typeof Editor>, { field, value }: typeof Message.cases.Typed.Type) =>
      $.model.pending
        ? $
        : $.evolve({ draft: { ...$.model.draft, [field]: value }, changed: true, status: '' }),
    ChangedIndexing: (
      $: Update<typeof Editor>,
      { value }: typeof Message.cases.ChangedIndexing.Type,
    ) =>
      $.model.pending
        ? $
        : $.evolve({ draft: { ...$.model.draft, showInSearch: value }, changed: true, status: '' }),
    TogglePreview: ($: Update<typeof Editor>) => $.evolve({ previewing: !$.model.previewing }),
    Save: ($: Update<typeof Editor>, { intent: action }: typeof Message.cases.Save.Type) =>
      $.model.pending || $.model.needsReload
        ? $
        : $.evolve({ pending: true, problem: '', status: '' }).run(
            SavePost.make({
              post: $.model.post,
              draft: $.model.draft,
              intent: action,
              newRoute: !$.props.postId,
              draftId: $.model.draftId,
            }).pipe(Command.map(Message.Finished)),
          ),
    Finished: (
      $: Update<typeof Editor>,
      { post, problem, savedId, draftId }: typeof Message.cases.Finished.Type,
    ) =>
      $.evolve({
        pending: false,
        needsReload: Boolean(savedId && !post),
        draftId,
        post: post ?? $.model.post,
        draft: post ? Draft.draftOf(post) : $.model.draft,
        changed: !post && $.model.changed,
        problem,
        status: problem ? '' : finishedStatus(post),
      }),
    Close: ($: Update<typeof Editor>) => {
      if ($.model.pending) {
        return $;
      }
      return $.model.changed ? $.evolve({ confirmingClose: true }) : $.run(closePost);
    },
    KeepEditing: ($: Update<typeof Editor>) => $.evolve({ confirmingClose: false }),
    Discard: ($: Update<typeof Editor>) => $.run(closePost),
  },
};
