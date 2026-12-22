import * as ProfileContract from '@repo/profile/contract/profile';
import * as Change from '@repo/sync/contract/change';
import * as SyncDb from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { Effect } from 'effect';

export type ProfileRow = Omit<
  ProfileContract.Profile,
  'updatedAt' | 'howIWork' | keyof ProfileContract.SearchSettings
> &
  ProfileContract.SearchSettings & {
    readonly howIWork: string;
    readonly organizationId: string;
    readonly updatedAt: Date;
  };

type RawProfileRow = {
  readonly id: string;
  readonly organization_id: string;
  readonly name: string;
  readonly headline: string;
  readonly pitch: string;
  readonly how_i_work: string;
  readonly voice: string;
  readonly email: string;
  readonly phone: string;
  readonly place: string;
  readonly links: string;
  readonly search_title: string;
  readonly search_description: string;
  readonly preview_image: string;
  readonly show_in_search: number;
  readonly updated_at: number;
};

function profileRow(row: RawProfileRow): ProfileRow {
  return {
    id: row.id,
    organizationId: row.organization_id,
    name: row.name,
    headline: row.headline,
    pitch: row.pitch,
    howIWork: row.how_i_work,
    voice: row.voice,
    email: row.email,
    phone: row.phone,
    place: row.place,
    links: SyncDb.fromJson<ReadonlyArray<ProfileContract.ProfileLink>>(row.links, []),
    searchTitle: row.search_title,
    searchDescription: row.search_description,
    previewImage: row.preview_image,
    showInSearch: SyncDb.fromIntBool(row.show_in_search),
    updatedAt: SyncDb.fromMs(row.updated_at),
  };
}

/** The public record of a row. The table shape stays inside this package. */
export function toRecord(row: ProfileRow): ProfileContract.Profile {
  return {
    id: row.id,
    name: row.name,
    headline: row.headline,
    pitch: row.pitch,
    howIWork: row.howIWork,
    voice: row.voice,
    email: row.email,
    phone: row.phone,
    place: row.place,
    links: row.links.map(({ label, url }) => ({ label, url })),
    searchTitle: row.searchTitle,
    searchDescription: row.searchDescription,
    previewImage: row.previewImage,
    showInSearch: row.showInSearch,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** The row of a record, in one organization. */
export function toRow(record: ProfileContract.Profile, organizationId: string): ProfileRow {
  return {
    ...record,
    organizationId,
    howIWork: record.howIWork ?? '',
    ...ProfileContract.searchSettingsOf(record),
    updatedAt: new Date(record.updatedAt),
  };
}

/** The change that writes a row to each client of its sync groups. */
export function toChange(row: ProfileRow) {
  return Change.upsertChange(ProfileContract.profileRecord, toRecord(row), {
    organizationId: row.organizationId,
  });
}

/** The profile of an organization, or undefined before its first edit. */
export function findProfile(db: SyncDb.SqlDatabase, organizationId: string) {
  return db
    .unsafe<RawProfileRow>('SELECT * FROM profiles WHERE organization_id = ? AND id = ?', [
      organizationId,
      ProfileContract.profileId,
    ])
    .pipe(Effect.map(([row]) => (row === undefined ? undefined : profileRow(row))));
}

/** Writes the whole profile of an organization, returning what SQLite stored. */
export function saveProfile(db: SyncDb.SqlDatabase, row: ProfileRow) {
  return db
    .unsafe<RawProfileRow>(
      `INSERT INTO profiles (
        id, organization_id, name, headline, pitch, how_i_work, voice, email,
        phone, place, links, search_title, search_description, preview_image,
        show_in_search, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (organization_id, id) DO UPDATE SET
        name = excluded.name,
        headline = excluded.headline,
        pitch = excluded.pitch,
        how_i_work = excluded.how_i_work,
        voice = excluded.voice,
        email = excluded.email,
        phone = excluded.phone,
        place = excluded.place,
        links = excluded.links,
        search_title = excluded.search_title,
        search_description = excluded.search_description,
        preview_image = excluded.preview_image,
        show_in_search = excluded.show_in_search,
        updated_at = excluded.updated_at
      RETURNING *`,
      [
        row.id,
        row.organizationId,
        row.name,
        row.headline,
        row.pitch,
        row.howIWork,
        row.voice,
        row.email,
        row.phone,
        row.place,
        SyncDb.toJson(row.links),
        row.searchTitle,
        row.searchDescription,
        row.previewImage,
        SyncDb.toIntBool(row.showInSearch),
        SyncDb.toMs(row.updatedAt),
      ],
    )
    .pipe(Effect.flatMap(storedRow('profiles')), Effect.map(profileRow));
}
