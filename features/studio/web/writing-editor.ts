import * as Editor from '@features/studio/model/writing-editor';
import * as Preview from '@features/studio/web/writing-preview';
import * as Alert from '@repo/design-system/ui/web/alert';
import { button } from '@repo/design-system/ui/web/button';
import { collapsible } from '@repo/design-system/ui/web/collapsible';
import { emptyState } from '@repo/design-system/ui/web/empty-state';
import { field } from '@repo/design-system/ui/web/field';
import { icon } from '@repo/design-system/ui/web/icon';
import { input } from '@repo/design-system/ui/web/input';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import { switchControl } from '@repo/design-system/ui/web/switch';
import { text } from '@repo/design-system/ui/web/text';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Typography from '@repo/design-system/ui/web/typography';
import * as Workspace from '@repo/design-system/ui/web/workspace';
import { Component } from 'effect/ui';
import { Html } from 'effect/ui/html';
import { ChevronDown, ChevronRight, CircleAlert } from 'lucide';

const { Message } = Editor;
type H = Html.H<typeof Message.Type>;
type Model = typeof Editor.definition.model.Type;
type TextField = typeof Message.cases.Typed.Type.field;

function postField(
  h: H,
  model: Model,
  key: TextField,
  label: string,
  options: {
    readonly multiline?: number;
    readonly placeholder?: string;
    readonly locked?: boolean;
    readonly max?: number;
  } = {},
) {
  const disabled = model.pending || options.locked === true;
  const props = {
    autocomplete: 'off',
    placeholder: options.placeholder,
    maxlength: options.max === undefined ? undefined : String(options.max),
  };
  const changed = ({ value }: { readonly value: string }) => Message.Typed({ field: key, value });
  const control = options.multiline
    ? textarea(h, { disabled })
        .attrs({ ...props, rows: String(options.multiline) })
        .value(model.draft[key])
        .on('input', changed)
    : input(h, { disabled }).attrs(props).value(model.draft[key]).on('input', changed);
  return field(h, {
    label,
    disabled,
    children: control,
  });
}

function searchFields(h: H, model: Model) {
  const { draft, post } = model;
  return collapsible(h, {
    key: 'post-search',
    view: (section) =>
      section
        .root()
        .class('border-t border-line pt-2')
        .children(
          section
            .trigger()
            .class('inline-flex min-h-11 items-center gap-2 font-medium')
            .children(
              icon(h, { icon: section.open ? ChevronDown : ChevronRight, size: 16 }),
              'Search and sharing',
            ),
          section.content().children(
            h.div.class('grid gap-4 py-3').children(
              postField(h, model, 'slug', 'Post URL', {
                locked: post?.slugLocked ?? false,
                placeholder: 'Generated from the title',
                max: 120,
              }),
              postField(h, model, 'searchTitle', 'Search title', {
                placeholder: draft.title || 'Post title',
                max: 120,
              }),
              postField(h, model, 'searchDescription', 'Search description', {
                multiline: 3,
                placeholder: draft.summary || 'Post summary',
                max: 320,
              }),
              postField(h, model, 'previewImage', 'Preview image URL', {
                placeholder: 'https://',
                max: 500,
              }),
              switchControl(h, {
                key: 'writing-indexing',
                label: 'Show this post in search engines',
                checked: draft.showInSearch,
                disabled: model.pending,
                onCheckedChange: (value) => Message.ChangedIndexing({ value }),
              }),
              h.div
                .class('grid gap-2 border-t border-line pt-3')
                .children(
                  Typography.h3(h).children('Search result'),
                  h.span
                    .class('break-all font-mono text-caption text-fg-muted')
                    .children(`/writing/${draft.slug || 'post-url'}`),
                  Typography.h4(h).children(
                    draft.searchTitle.trim() || draft.title.trim() || 'Untitled draft',
                  ),
                  Typography.muted(h).children(
                    draft.searchDescription.trim() || draft.summary.trim(),
                  ),
                ),
            ),
          ),
        ),
  });
}

function actions(h: H, { pending, post, changed, needsReload }: Model) {
  if (needsReload) {
    return button(h, { variant: 'outline', label: 'Reload post', onPress: Message.RetryRead() });
  }
  const live = post?.status === 'published';
  const label = live ? 'Save changes' : 'Publish post';
  return h.div.class('flex flex-wrap items-center gap-2').children(
    button(h, {
      variant: 'primary',
      label,
      disabled: live && !changed,
      loading: pending,
      loadingLabel: 'Updating post…',
      onPress: Message.Save({ intent: live ? 'save' : 'publish' }),
    }),
    button(h, {
      variant: 'outline',
      label: live ? 'Unpublish post' : 'Save draft',
      disabled: pending || (live && changed),
      onPress: Message.Save({ intent: live ? 'unpublish' : 'save' }),
    }),
    live &&
      h.a
        .attrs({
          href: `/writing/${encodeURIComponent(post.slug)}`,
          target: '_blank',
          rel: 'noopener noreferrer',
        })
        .class('min-h-11 content-center underline')
        .children('View published post'),
  );
}

function editor(h: H, model: Model) {
  return h.div.class('mx-auto grid w-full max-w-xl gap-5').children(
    h.div.class('flex flex-wrap items-center justify-between gap-2').children(
      Typography.muted(h).children(model.post?.status === 'published' ? 'Published' : 'Draft'),
      button(h, {
        variant: 'ghost',
        label: model.previewing ? 'Edit post' : 'Preview post',
        onPress: Message.TogglePreview(),
      }),
    ),
    model.previewing
      ? Preview.preview(h, model.draft.title, model.draft.summary, model.draft.body)
      : h.div
          .class('grid gap-4')
          .children(
            postField(h, model, 'title', 'Title', { max: 160 }),
            postField(h, model, 'summary', 'Summary', { multiline: 2, max: 400 }),
            postField(h, model, 'body', 'Body (Markdown)', { multiline: 15, max: 100_000 }),
            searchFields(h, model),
          ),
    text(h).attr('role', 'status').children(model.status),
    model.problem &&
      Alert.alert(h, { variant: 'destructive', icon: CircleAlert, description: model.problem }),
    model.confirmingClose
      ? h.div.class('grid gap-3 border-t border-line pt-3').children(
          Typography.h3(h).children('Discard unsaved changes?'),
          h.div.class('flex flex-wrap items-center gap-2').children(
            button(h, {
              variant: 'outline',
              label: 'Keep editing',
              onPress: Message.KeepEditing(),
            }),
            button(h, {
              variant: 'destructive',
              label: 'Discard changes',
              onPress: Message.Discard(),
            }),
          ),
        )
      : actions(h, model),
  );
}

function editorContent(h: H, model: Model, postId: string) {
  if (!model.loaded) {
    return h.div
      .attrs({ role: 'group', 'aria-label': 'Loading post', 'aria-busy': 'true' })
      .class('grid gap-3')
      .children(skeleton(h, { height: 11 }), skeleton(h, { height: 16 }));
  }
  if (postId && !model.post) {
    return emptyState(h, {
      tone: 'error',
      title: 'Could not open the post',
      description: model.problem,
      action: button(h, { variant: 'outline', label: 'Reload post', onPress: Message.RetryRead() }),
    });
  }
  return editor(h, model);
}

export const WritingEditor = Html.component(Editor.definition)
  .make({
    ...Editor.logic,
    view: (h, model) =>
      Workspace.detail(h, {
        title: h.props.postId ? 'Edit post' : 'New post',
        standalone: true,
        closeLabel: 'Back to writing',
        onClose: Message.Close(),
        dismissible: !model.pending,
        dirty: model.changed,
        children: editorContent(h, model, h.props.postId),
      }),
  })
  .pipe(Component.provide(Editor.layers));
