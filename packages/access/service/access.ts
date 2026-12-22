import * as Access2 from '@repo/access/contract/access';
import * as Membership from '@repo/access/repo/membership';
import type { Actor } from '@repo/identity/types/actor';
import * as EngineGroups from '@repo/sync/contract/engine-groups';
import * as Database2 from '@repo/sync/service/database';
import type { SqlDatabase } from '@repo/sync/service/database';
import { SyncGroups } from '@repo/sync/service/sync-groups';
import type { Granted } from '@repo/sync/service/sync-groups';
import { Context, Effect, Layer } from 'effect';

/**
 * Who may see what. `groupsFor` names the sync groups an actor may load:
 * the organization and the user's own group load at once, and each space of
 * the actor loads when a gate asks for it. `canUseGroup` is the write check
 * that the sync engine runs for each server change, in its transaction.
 */
export class Access extends Context.Service<
  Access,
  {
    readonly groupsFor: (actor: Actor) => Effect.Effect<Granted, unknown>;
    readonly canUseGroup: (
      db: SqlDatabase,
      actor: Actor,
      group: string,
    ) => Effect.Effect<boolean, unknown>;
  }
>()('access/Access') {}

/**
 * The access check for a record in a space: the general space, or a space
 * the actor is a member of. It runs in the transaction it is given.
 */
function canUseSpace(db: SqlDatabase, actor: Actor, spaceId: string) {
  return spaceId === Access2.generalSpaceId
    ? Effect.succeed(true)
    : Membership.findMembership(db, actor.organizationId, spaceId, actor.userId).pipe(
        Effect.map(Boolean),
      );
}

/**
 * The write check for a record of one sync group. The actor's organization
 * and own user group pass. A space group passes for a member of the space.
 * Every other group fails, so a new kind of group needs a rule here first.
 */
function canUseGroup(db: SqlDatabase, actor: Actor, group: string) {
  if (
    group === EngineGroups.organizationGroup.of(actor.organizationId) ||
    group === EngineGroups.userGroup.of(actor.userId)
  ) {
    return Effect.succeed(true);
  }
  const spaceId = Access2.spaceGroup.idOf(group);
  return spaceId === undefined ? Effect.succeed(false) : canUseSpace(db, actor, spaceId);
}

const AccessLive = Layer.effect(Access)(
  Effect.gen(function* () {
    const db = yield* Database2.Database;
    return {
      groupsFor: (actor) =>
        Membership.spacesOf(db, actor.organizationId, actor.userId).pipe(
          Effect.map((spaceIds) => ({
            eager: [
              EngineGroups.organizationGroup.of(actor.organizationId),
              EngineGroups.userGroup.of(actor.userId),
            ],
            lazy: [Access2.generalSpaceId, ...spaceIds].map(Access2.spaceGroup.of),
          })),
        ),
      canUseGroup,
    };
  }),
);

/**
 * The sync engine's `SyncGroups` seam, filled by access. A server app
 * provides this Layer next to `SyncServer`. It also gives `Access`.
 */
export const SyncGroupsFromAccess = Layer.effect(SyncGroups)(
  Access.pipe(
    Effect.map((access) => ({ groupsFor: access.groupsFor, canUse: access.canUseGroup })),
  ),
).pipe(Layer.provideMerge(AccessLive));
