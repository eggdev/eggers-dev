import * as Profile from '@repo/profile/contract/profile';
import * as Fields from '@repo/sync/contract/fields';
import * as Client from '@repo/sync/ui/client';
import { Schema } from 'effect';
import type { Layer } from 'effect';
import { Query } from 'effect/ui';

const profileSchema = Schema.declare((input): input is Profile.Profile =>
  Fields.matches(Profile.profileRecord.fields, input),
);

/** The organization's live profile is absent before the first edit. */
export class ProfileQuery extends Query.StreamService<ProfileQuery>()('profile/ProfileQuery', {
  success: Schema.UndefinedOr(profileSchema),
  idleTimeToLive: '0 seconds',
}) {
  static readonly layer: Layer.Layer<ProfileQuery, never, Client.ClientSync> = this.toLayer(
    Client.clientQuery(() => Client.recordValue(Profile.profileRecord, Profile.profileId)),
  );
}
