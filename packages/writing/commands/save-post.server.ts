import { serverChange } from '@repo/sync/commands/server-change.server';
import * as Change from '@repo/sync/contract/change';
import * as Checks from '@repo/writing/contract/checks';
import * as Contract from '@repo/writing/contract/writing';
import * as Post from '@repo/writing/repo/post';
import { Clock, Effect } from 'effect';

export const savePostServer = serverChange(Contract.savePost, {
  run: (input, { db, actor: { organizationId }, refuse }) =>
    Effect.gen(function* () {
      if (!Checks.validPostVersion(input.id, input.expectedVersion)) {
        return yield* refuse('invalid-value', 'The post ID or version is invalid.');
      }
      const edit = {
        ...input,
        slug: Checks.normalizeSlug(input.slug),
        title: input.title.trim(),
        summary: input.summary.trim(),
        searchTitle: input.searchTitle.trim(),
        searchDescription: input.searchDescription.trim(),
        previewImage: input.previewImage.trim(),
      };
      if (edit.slug.length > 120 || (edit.slug === '' && input.slug.trim() !== '')) {
        return yield* refuse('invalid-value', 'Enter a slug with letters or numbers.');
      }
      if (!Checks.validPreviewImage(edit.previewImage)) {
        return yield* refuse('invalid-value', 'Enter an HTTPS address for the preview image.');
      }
      const current = yield* Post.findStudio(db, organizationId, edit.id);
      if (edit.expectedVersion !== 0 && !current) {
        return yield* refuse('not-found', 'This post does not exist.');
      }
      if ((current?.version ?? 0) !== edit.expectedVersion) {
        return yield* refuse('version-conflict', 'This post changed since you opened it.');
      }
      if (current?.slugLocked && current.slug !== edit.slug) {
        return yield* refuse('slug-locked', 'The slug is fixed after the post is first published.');
      }
      if (current?.status === 'published' && !Checks.isComplete(edit)) {
        return yield* refuse(
          'invalid-value',
          'A published post needs a title, summary, body and slug.',
        );
      }
      if (yield* Post.isSlugTaken(db, organizationId, edit.slug, edit.id)) {
        return yield* refuse('slug-taken', 'Another post uses this slug.');
      }
      const now = yield* Clock.currentTimeMillis;
      const revision = yield* Post.save(db, organizationId, edit, now);
      if (!revision) {
        if (yield* Post.isSlugTaken(db, organizationId, edit.slug, edit.id)) {
          return yield* refuse('slug-taken', 'Another post uses this slug.');
        }
        return yield* refuse('version-conflict', 'This post changed since you opened it.');
      }
      return [Change.upsertChange(Contract.postRecord, revision, { organizationId })];
    }),
});
