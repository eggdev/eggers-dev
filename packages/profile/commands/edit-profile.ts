import * as ProfileContract from '@repo/profile/contract/profile';
import * as Command from '@repo/sync/contract/command';

/**
 * The local change of `profile/edit`: each field that the input names shows
 * at once. A field left out keeps its value. Before the first edit, the
 * profile starts empty.
 */
export const editProfileLocal = Command.localChange(ProfileContract.editProfile, (draft, input) => {
  const current =
    draft.get(ProfileContract.profileRecord, ProfileContract.profileId) ??
    ProfileContract.emptyProfile(input.at);
  draft.put(ProfileContract.profileRecord, {
    ...current,
    name: input.name ?? current.name,
    headline: input.headline ?? current.headline,
    pitch: input.pitch ?? current.pitch,
    howIWork: input.howIWork ?? current.howIWork ?? '',
    voice: input.voice ?? current.voice,
    email: input.email ?? current.email,
    phone: input.phone ?? current.phone,
    place: input.place ?? current.place,
    links: input.links ?? current.links,
    searchTitle: input.searchTitle ?? current.searchTitle ?? '',
    searchDescription: input.searchDescription ?? current.searchDescription ?? '',
    previewImage: input.previewImage ?? current.previewImage ?? '',
    showInSearch: input.showInSearch ?? current.showInSearch ?? true,
    updatedAt: input.at,
  });
});
