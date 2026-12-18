import { profileId, profileRecord, searchSettingsOf } from '@repo/profile/contract/profile';
import type { Profile } from '@repo/profile/contract/profile';
import { profiles } from '@repo/profile/repo/schema';
import type { ProfileRow } from '@repo/profile/repo/schema';
import { upsertChange } from '@repo/sync/contract/change';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { and, eq, getTableName } from 'drizzle-orm';
import { Effect } from 'effect';

/** The public record of a row. The table shape stays inside this package. */
export function toRecord(row: ProfileRow): Profile {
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
    links: row.links.map((link) => ({ label: link.label, url: link.url })),
    searchTitle: row.searchTitle,
    searchDescription: row.searchDescription,
    previewImage: row.previewImage,
    showInSearch: row.showInSearch,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** The row of a record, in one organization. */
export function toRow(record: Profile, organizationId: string): ProfileRow {
  return {
    id: record.id,
    organizationId,
    name: record.name,
    headline: record.headline,
    pitch: record.pitch,
    howIWork: record.howIWork ?? '',
    voice: record.voice,
    email: record.email,
    phone: record.phone,
    place: record.place,
    links: record.links,
    ...searchSettingsOf(record),
    updatedAt: new Date(record.updatedAt),
  };
}

/** The change that writes a row to each client of its sync groups. */
export function toChange(row: ProfileRow) {
  return upsertChange(profileRecord, toRecord(row), { organizationId: row.organizationId });
}

/** The profile of an organization, or undefined before its first edit. */
export function findProfile(db: DrizzleDatabase, organizationId: string) {
  return db
    .select()
    .from(profiles)
    .where(and(eq(profiles.organizationId, organizationId), eq(profiles.id, profileId)))
    .pipe(Effect.map((rows) => rows[0]));
}

/** Writes the whole profile of an organization: it inserts the row, or replaces each field. */
export function saveProfile(db: DrizzleDatabase, row: ProfileRow) {
  const { id: _id, organizationId: _organizationId, ...fields } = row;
  return db
    .insert(profiles)
    .values(row)
    .onConflictDoUpdate({ target: [profiles.organizationId, profiles.id], set: fields })
    .returning()
    .pipe(Effect.flatMap(storedRow(getTableName(profiles))));
}
