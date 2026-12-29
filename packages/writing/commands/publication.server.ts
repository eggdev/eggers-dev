import type { RunContext } from '@repo/sync/commands/server-change.server';
import * as Change from '@repo/sync/contract/change';
import * as Checks from '@repo/writing/contract/checks';
import * as Contract from '@repo/writing/contract/writing';
import * as Post from '@repo/writing/repo/post';
import { Clock, Effect } from 'effect';

export function changePublication(
  { id, expectedVersion }: { readonly id: string; readonly expectedVersion: number },
  { db, actor: { organizationId }, refuse }: RunContext<'invalid-state' | 'version-conflict'>,
  publish: boolean,
) {
  return Effect.gen(function* () {
    const current = yield* Post.findStudio(db, organizationId, id);
    if (!current) {
      return yield* refuse('not-found', 'This post does not exist.');
    }
    if (current.version !== expectedVersion) {
      return yield* refuse('version-conflict', 'This post changed since you opened it.');
    }
    if ((current.status === 'published') === publish) {
      return yield* refuse(
        'invalid-state',
        publish ? 'This post is already published.' : 'This post is already a draft.',
      );
    }
    if (publish && !Checks.isComplete(current)) {
      return yield* refuse(
        'invalid-input',
        'Before publishing, add a title, summary, body and slug.',
      );
    }
    const now = yield* Clock.currentTimeMillis;
    const revision = yield* Post.setPublication(
      db,
      organizationId,
      id,
      expectedVersion,
      now,
      publish ? now : null,
    );
    if (!revision) {
      return yield* refuse('version-conflict', 'This post changed since you opened it.');
    }
    return [Change.upsertChange(Contract.postRecord, revision, { organizationId })];
  });
}
