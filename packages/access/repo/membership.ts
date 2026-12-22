import * as Access from '@repo/access/contract/access';
import type { Membership } from '@repo/access/contract/access';
import * as Change from '@repo/sync/contract/change';
import * as Database from '@repo/sync/service/database';
import type { SqlDatabase } from '@repo/sync/service/database';
import { storedRow } from '@repo/sync/service/stored-row';
import { Effect } from 'effect';

export type MembershipRow = {
  readonly organizationId: string;
  readonly spaceId: string;
  readonly userId: string;
  readonly joinedAt: Date;
};

type RawMembershipRow = {
  readonly organization_id: unknown;
  readonly space_id: unknown;
  readonly user_id: unknown;
  readonly joined_at: unknown;
};

function mapMembershipRow(row: RawMembershipRow): MembershipRow {
  return {
    organizationId: Database.asString(row.organization_id),
    spaceId: Database.asString(row.space_id),
    userId: Database.asString(row.user_id),
    joinedAt: Database.fromMs(row.joined_at),
  };
}

export function toRecord(row: MembershipRow): Membership {
  return {
    id: Access.membershipId(row.spaceId, row.userId),
    spaceId: row.spaceId,
    userId: row.userId,
    joinedAt: row.joinedAt.toISOString(),
  };
}

export function toRow(record: Membership, organizationId: string): MembershipRow {
  return {
    organizationId,
    spaceId: record.spaceId,
    userId: record.userId,
    joinedAt: new Date(record.joinedAt),
  };
}

export function joinedChange(row: MembershipRow) {
  return Change.upsertChange(Access.membershipRecord, toRecord(row), {
    organizationId: row.organizationId,
  });
}

export function leftChange(row: MembershipRow) {
  return Change.deleteChange(Access.membershipRecord, toRecord(row), {
    organizationId: row.organizationId,
  });
}

export function findMembership(
  db: SqlDatabase,
  organizationId: string,
  spaceId: string,
  userId: string,
): Effect.Effect<MembershipRow | undefined, unknown> {
  return db
    .unsafe<RawMembershipRow>(
      `SELECT organization_id, space_id, user_id, joined_at FROM space_memberships
       WHERE organization_id = ? AND space_id = ? AND user_id = ? LIMIT 1`,
      [organizationId, spaceId, userId],
    )
    .pipe(Effect.map((rows) => (rows[0] ? mapMembershipRow(rows[0]) : undefined)));
}

export function insertMembership(db: SqlDatabase, row: MembershipRow) {
  return db
    .unsafe<RawMembershipRow>(
      `INSERT INTO space_memberships (organization_id, space_id, user_id, joined_at)
       VALUES (?, ?, ?, ?)
       RETURNING organization_id, space_id, user_id, joined_at`,
      [row.organizationId, row.spaceId, row.userId, Database.toMs(row.joinedAt)],
    )
    .pipe(
      Effect.map((rows) => rows.map(mapMembershipRow)),
      Effect.flatMap(storedRow('space_memberships')),
    );
}

export function deleteMembership(db: SqlDatabase, row: MembershipRow) {
  return db.unsafe(
    `DELETE FROM space_memberships WHERE organization_id = ? AND space_id = ? AND user_id = ?`,
    [row.organizationId, row.spaceId, row.userId],
  );
}

export function spacesOf(
  db: SqlDatabase,
  organizationId: string,
  userId: string,
): Effect.Effect<ReadonlyArray<string>, unknown> {
  return db
    .unsafe<{ readonly space_id: unknown }>(
      `SELECT space_id FROM space_memberships WHERE organization_id = ? AND user_id = ?`,
      [organizationId, userId],
    )
    .pipe(Effect.map((rows) => rows.map((row) => Database.asString(row.space_id))));
}
