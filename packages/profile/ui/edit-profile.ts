import * as ProfileContract from '@repo/profile/contract/profile';
import type { CallOf } from '@repo/sync/contract/fields';
import * as Client from '@repo/sync/ui/client';
import { Effect, Schema } from 'effect';
import type { Layer } from 'effect';
import { Command } from 'effect/ui';

const optionalText = Schema.optionalKey(Schema.NullOr(Schema.String));

const editFields = {
  name: optionalText,
  headline: optionalText,
  pitch: optionalText,
  howIWork: optionalText,
  voice: optionalText,
  email: optionalText,
  phone: optionalText,
  place: optionalText,
  links: Schema.optionalKey(
    Schema.NullOr(Schema.Array(Schema.Struct({ label: Schema.String, url: Schema.String }))),
  ),
  searchTitle: optionalText,
  searchDescription: optionalText,
  previewImage: optionalText,
  showInSearch: Schema.optionalKey(Schema.NullOr(Schema.Boolean)),
  at: Schema.optionalKey(Schema.String),
};

type EditInput = CallOf<typeof ProfileContract.editProfile.input>;

/** Runs the optimistic profile edit and returns its sync transaction ID. */
export class EditProfile extends Command.Service<EditProfile>()('profile/EditProfile', {
  args: editFields,
  success: Schema.String,
}) {
  static readonly layer: Layer.Layer<EditProfile, never, Client.ClientSync> = this.toLayer(
    Effect.map(
      Client.ClientSync,
      (pool) => (input: EditInput) =>
        Client.runCommand(ProfileContract.editProfile, input).pipe(
          Effect.provideService(Client.ClientSync, pool),
        ),
    ),
  );
}
