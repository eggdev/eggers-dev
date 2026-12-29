import * as Studio from '@features/studio/gate';
import * as List from '@features/studio/model/writing-list';
import { button } from '@repo/design-system/ui/web/button';
import { emptyState } from '@repo/design-system/ui/web/empty-state';
import { skeleton } from '@repo/design-system/ui/web/skeleton';
import * as Workspace from '@repo/design-system/ui/web/workspace';
import { Html } from 'effect/ui/html';

const { Message } = List;
type Model = typeof List.definition.model.Type;

function postsContent(h: Html.H<typeof Message.Type>, posts: Model['posts'], failed: boolean) {
  if (failed) {
    return emptyState(h, {
      tone: 'error',
      title: 'Could not load posts',
      description: 'Check your connection and reload the list.',
      action: button(h, { variant: 'outline', label: 'Reload posts', onPress: Message.Retry() }),
    });
  }
  if (!posts) {
    return h.div
      .attrs({ role: 'group', 'aria-label': 'Loading posts', 'aria-busy': 'true' })
      .class('grid gap-3')
      .children(skeleton(h, { height: 11 }), skeleton(h, { height: 11 }));
  }
  if (posts.length === 0) {
    return emptyState(h, { title: 'No posts yet', description: 'Create a post to start a draft.' });
  }
  return h.div.class('flex flex-col').children(
    ...posts.map((post) =>
      Workspace.row(h, {
        title: post.title || 'Untitled draft',
        href: Studio.studioPaths.post(post.id),
        meta: h.span.children(post.status === 'draft' ? 'Draft' : 'Published'),
      }).key(post.id),
    ),
  );
}

export const WritingScreen = Html.component(List.definition).make({
  ...List.logic,
  view: (h, { posts, failed }) =>
    Workspace.collection(h, {
      title: 'Writing',
      back: h.a
        .attr('href', Studio.studioPaths.profile)
        .class('min-h-11 content-center underline')
        .children('Profile'),
      action: button(h, {
        element: h.a.attr('href', Studio.studioPaths.newPost),
        variant: 'primary',
        label: 'New post',
      }),
      children: postsContent(h, posts, failed),
    }),
});
