import * as Alert from '@repo/design-system/ui/web/alert';
import { button } from '@repo/design-system/ui/web/button';
import { collapsible } from '@repo/design-system/ui/web/collapsible';
import { emptyState } from '@repo/design-system/ui/web/empty-state';
import { field } from '@repo/design-system/ui/web/field';
import { icon } from '@repo/design-system/ui/web/icon';
import { input } from '@repo/design-system/ui/web/input';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import { switchControl } from '@repo/design-system/ui/web/switch';
import { textarea } from '@repo/design-system/ui/web/textarea';
import * as Typography from '@repo/design-system/ui/web/typography';
import type { Html } from 'effect/ui/html';
import { ChevronDown, ChevronRight, CircleAlert } from 'lucide';

import * as Public from '@/src/proposals/blogs-public';

type H = Html.H<never>;
type Direction = 'a' | 'b';
type State = 'empty' | 'loading' | 'retry' | 'refused' | 'private';

const draft = 'What I changed after testing the company directory';
const draftText =
  'The directory was quick to load, but it still took too long to find a company worth following. I started by watching what happened when I returned to the list after opening a result.';

const disclosureClass =
  'inline-flex min-h-11 items-center gap-2 font-medium text-fg transition-control duration-(--speed-quick) hover:text-fg-muted';

function disclosureLabel(h: H, open: boolean, text: string) {
  return h.span
    .class('inline-flex items-center gap-2')
    .children(icon(h, { icon: open ? ChevronDown : ChevronRight, size: 16 }), text);
}

function editor(h: H, key: string, refused = false, published = false, blank = false) {
  const title = published ? Public.posts[0].title : draft;
  const summary = published
    ? Public.posts[0].text
    : 'What I changed after watching people return from a company page.';
  const body = published ? Public.posts[0].body : draftText;
  const searchTitle = published ? title : 'Lessons from testing a company directory';
  const slug = published
    ? 'what-a-small-career-site-should-remember'
    : 'testing-the-company-directory';
  return h.div
    .id(`${key}-editor`)
    .class('grid w-full max-w-xl min-w-0 gap-4')
    .children(
      h.div
        .class('grid gap-1')
        .children(
          Typography.h4(h).children(blank ? 'New draft' : 'Edit post'),
          Typography.muted(h).children(published ? 'Published' : 'Draft'),
        ),
      refused &&
        Alert.alert(h, {
          icon: CircleAlert,
          variant: 'destructive',
          description:
            'Could not save draft. Check your connection and save again. Your changes are still here.',
        }),
      field(h, {
        label: 'Title',
        htmlFor: `${key}-title`,
        children: input(h).value(blank ? '' : title),
      }),
      field(h, {
        label: 'Summary',
        htmlFor: `${key}-summary`,
        children: input(h).value(blank ? '' : summary),
      }),
      field(h, {
        label: 'Body',
        htmlFor: `${key}-body`,
        children: textarea(h)
          .attr('rows', '6')
          .value(blank ? '' : body),
      }),
      !blank &&
        collapsible(h, {
          key: `${key}-preview`,
          view: (disclosure) =>
            disclosure.root().children(
              disclosure
                .trigger()
                .class(disclosureClass)
                .children(disclosureLabel(h, disclosure.open, 'Preview post')),
              disclosure
                .content()
                .children(
                  Typography.h4(h).children(title),
                  Typography.lead(h).children(summary),
                  Typography.p(h).children(body),
                ),
            ),
        }),
      collapsible(h, {
        key: `${key}-search`,
        view: (disclosure) =>
          disclosure
            .root()
            .class('border-t border-line pt-1')
            .children(
              disclosure
                .trigger()
                .class(disclosureClass)
                .children(disclosureLabel(h, disclosure.open, 'Search and sharing')),
              disclosure
                .content()
                .class('grid gap-3 pt-2')
                .children(
                  field(h, {
                    label: 'Post URL',
                    htmlFor: `${key}-slug`,
                    children: input(h).value(blank ? '' : slug),
                  }),
                  field(h, {
                    label: 'Search title',
                    htmlFor: `${key}-search-title`,
                    children: input(h).value(blank ? '' : searchTitle),
                  }),
                  field(h, {
                    label: 'Search description',
                    htmlFor: `${key}-search-description`,
                    children: textarea(h).attr('rows', '2'),
                  }),
                  field(h, {
                    label: 'Preview image URL',
                    htmlFor: `${key}-preview-image`,
                    children: input(h),
                  }),
                  switchControl(h, {
                    key: `${key}-indexing`,
                    label: 'Show this post in search engines',
                    defaultChecked: true,
                  }),
                  !blank &&
                    h.div
                      .class('grid gap-2 border-t border-line pt-3')
                      .children(
                        h.span.class('font-medium').children('Search result'),
                        h.span
                          .class('break-all font-mono text-caption text-fg-muted')
                          .children(`eggers.dev/writing/${slug}`),
                        h.span.class('font-medium').children(searchTitle),
                        Typography.muted(h).children(summary),
                        h.span.class('font-medium').children('Shared link'),
                        h.span.class('font-medium').children(searchTitle),
                        Typography.muted(h).children(summary),
                      ),
                ),
            ),
      }),
      h.div.class('flex flex-wrap items-center gap-2').children(
        button(h, {
          variant: 'primary',
          label: published ? 'Save changes' : 'Publish post',
          size: 'lg',
        }),
        button(h, {
          variant: 'outline',
          label: published ? 'Unpublish post' : 'Save draft',
          size: 'lg',
        }),
      ),
    );
}

function postList(h: H, key: string) {
  return h.div
    .class('grid min-w-0 content-start gap-2')
    .children(
      h.a.attr('href', `#${key}-editor`).class(Public.textLink).children(draft),
      Typography.muted(h).children('Draft'),
      h.div
        .class('grid gap-1 border-t border-line py-3')
        .children(
          h.a
            .attr('href', `#${key}-published-editor`)
            .class(Public.textLink)
            .children(Public.posts[0].title),
          Typography.muted(h).children('Published'),
        ),
    );
}

function splitEditor(h: H, desktop: boolean, key: string) {
  return desktop
    ? h.div
        .class('grid grid-cols-3 gap-5')
        .children(postList(h, key), h.div.class('col-span-2 min-w-0').children(editor(h, key)))
    : h.div.class('grid gap-3').children(
        collapsible(h, {
          key: `${key}-posts`,
          view: (disclosure) =>
            disclosure.root().children(
              disclosure
                .trigger()
                .class(disclosureClass)
                .children(disclosureLabel(h, disclosure.open, 'All posts')),
              disclosure.content().children(postList(h, key)),
            ),
        }),
        editor(h, key),
      );
}

export function studio(h: H, direction: Direction, desktop: boolean, key: string) {
  return h.div.class('grid bg-surface').children(
    h.div
      .id(`${key}-studio`)
      .class('grid gap-5 px-5 py-6')
      .children(
        h.header
          .class('grid gap-2')
          .children(
            Typography.muted(h).children('Studio profile'),
            Typography.h3(h).children('Writing'),
          ),
        collapsible(h, {
          key: `${key}-new-post`,
          view: (disclosure) =>
            disclosure.root().children(
              disclosure
                .trigger()
                .class(disclosureClass)
                .children(disclosureLabel(h, disclosure.open, 'New post')),
              disclosure.content().children(editor(h, `${key}-new`, false, false, true)),
            ),
        }),
        direction === 'a' ? postList(h, key) : splitEditor(h, desktop, key),
      ),
    direction === 'a' &&
      h.div
        .class('grid gap-3 border-t border-line px-5 py-6')
        .children(
          h.a.attr('href', `#${key}-studio`).class(Public.textLink).children('Back to posts'),
          editor(h, key),
        ),
    collapsible(h, {
      key: `${key}-published`,
      view: (disclosure) =>
        disclosure
          .root()
          .id(`${key}-published-editor`)
          .class('border-t border-line px-5 py-3')
          .children(
            disclosure
              .trigger()
              .class(disclosureClass)
              .children(disclosureLabel(h, disclosure.open, 'Published post editor')),
            disclosure.content().children(editor(h, `${key}-published-form`, false, true)),
          ),
    }),
  );
}

export function studioState(h: H, state: State, key: string) {
  const title = {
    empty: 'No posts',
    loading: 'Studio writing',
    retry: 'Studio writing',
    refused: 'Studio writing',
    private: 'Studio access required',
  }[state];
  return h.div.class('grid gap-3 bg-surface px-5 py-5').children(
    Typography.h3(h).children(title),
    state === 'empty' &&
      emptyState(h, {
        title: 'Write your first post',
        description: 'Saved drafts and published posts appear here.',
        action: button(h, { variant: 'outline', size: 'lg', label: 'New post' }),
      }),
    state === 'loading' &&
      h.div
        .attrs({ role: 'group', 'aria-busy': 'true', 'aria-label': 'Loading posts' })
        .class('grid gap-3')
        .children(
          skeleton(h, { height: 5, width: '80%' }),
          skeleton(h, { height: 5, width: '65%' }),
        ),
    state === 'retry' &&
      Alert.alert(h, {
        icon: CircleAlert,
        variant: 'destructive',
        description: 'Could not load posts. Check your connection and reload the list.',
      }),
    state === 'retry' &&
      button(h, { variant: 'outline', size: 'lg', label: 'Reload posts' }).class(
        'justify-self-start',
      ),
    state === 'refused' && editor(h, key, true),
    state === 'private' &&
      Typography.muted(h).children('Sign in with the owner account to open Studio.'),
    state === 'private' &&
      h.a.attr('href', '/studio').class(Public.textLink).children('Open Studio'),
  );
}
