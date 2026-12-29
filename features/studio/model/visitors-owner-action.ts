import * as VisitorChatsHttp from '@repo/chat/ui/visitor-chats-http';
import * as StudioHttp from '@repo/sync/ui/studio-http';
import { Effect, Schema } from 'effect';
import { Command } from 'effect/ui';

export class MarkVisitorOwnerAction extends Command.Service<MarkVisitorOwnerAction>()(
  'StudioVisitors/MarkVisitorOwner',
  {
    args: { visitor: Schema.String, isOwner: Schema.Boolean },
    success: Schema.Boolean,
  },
) {
  static readonly layer = this.toLayer(
    Effect.map(
      StudioHttp.StudioHttp,
      (http) =>
        ({ visitor, isOwner }: { readonly visitor: string; readonly isOwner: boolean }) =>
          VisitorChatsHttp.markVisitorOwner({ visitor, isOwner }).pipe(
            Effect.provideService(StudioHttp.StudioHttp, http),
            Effect.as(true),
            Effect.catchCause(() => Effect.succeed(false)),
          ),
    ),
  );
}
