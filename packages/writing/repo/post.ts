import type { TypeOf } from '@repo/sync/contract/fields';
import * as SyncDb from '@repo/sync/service/database';
import type { SqlDatabase } from '@repo/sync/service/database';
import type {
  PublishedPost,
  PublishedPostSummary,
  StudioPost,
  StudioPostSummary,
  savePost,
} from '@repo/writing/contract/writing';
import { Effect } from 'effect';

type PublicRow = {
  readonly slug: string;
  readonly title: string;
  readonly summary: string;
  readonly publishedAt: number;
  readonly updatedAt: number;
  readonly showInSearch: number;
};

type StudioRow = Omit<PublicRow, 'publishedAt'> & {
  readonly id: string;
  readonly createdAt: number;
  readonly publishedAt: number | null;
  readonly firstPublishedAt: number | null;
  readonly version: number;
};

type ContentRow = Pick<StudioPost, 'body' | 'searchTitle' | 'searchDescription' | 'previewImage'>;

const summaryFields = `slug, title, summary, published_at AS publishedAt, updated_at AS updatedAt,
  show_in_search AS showInSearch`;
const studioFields = `${summaryFields}, id, created_at AS createdAt,
  first_published_at AS firstPublishedAt, version`;
const contentFields = `body, search_title AS searchTitle, search_description AS searchDescription,
  preview_image AS previewImage`;

function publicSummary(row: PublicRow): PublishedPostSummary {
  return {
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    publishedAt: new Date(row.publishedAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
    showInSearch: SyncDb.fromIntBool(row.showInSearch),
  };
}

function studioSummary(row: StudioRow): StudioPostSummary {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    createdAt: new Date(row.createdAt).toISOString(),
    publishedAt: row.publishedAt === null ? null : new Date(row.publishedAt).toISOString(),
    updatedAt: new Date(row.updatedAt).toISOString(),
    showInSearch: SyncDb.fromIntBool(row.showInSearch),
    status: row.publishedAt === null ? 'draft' : 'published',
    slugLocked: row.firstPublishedAt !== null,
    version: row.version,
  };
}

function content(row: ContentRow): ContentRow {
  return {
    body: row.body,
    searchTitle: row.searchTitle,
    searchDescription: row.searchDescription,
    previewImage: row.previewImage,
  };
}

/** Only projected summaries enter the archive or sitemap. SQLite treats a limit of -1 as unlimited. */
export function listPublished(db: SqlDatabase, organizationId: string, limit: number) {
  return db
    .unsafe<PublicRow>(
      `SELECT ${summaryFields} FROM writing_posts
       WHERE organization_id = ? AND published_at IS NOT NULL
       ORDER BY published_at DESC, slug LIMIT ?`,
      [organizationId, limit],
    )
    .pipe(Effect.map((rows) => rows.map(publicSummary)));
}

export function findPublished(db: SqlDatabase, organizationId: string, slug: string) {
  return db
    .unsafe<PublicRow & ContentRow>(
      `SELECT ${summaryFields}, ${contentFields} FROM writing_posts
       WHERE organization_id = ? AND slug = ? AND published_at IS NOT NULL`,
      [organizationId, slug],
    )
    .pipe(
      Effect.map(([row]): PublishedPost | null =>
        row ? { ...publicSummary(row), ...content(row) } : null,
      ),
    );
}

export function listStudio(db: SqlDatabase, organizationId: string) {
  return db
    .unsafe<StudioRow>(
      `SELECT ${studioFields} FROM writing_posts
       WHERE organization_id = ? ORDER BY updated_at DESC, id`,
      [organizationId],
    )
    .pipe(Effect.map((rows) => rows.map(studioSummary)));
}

export function findStudio(db: SqlDatabase, organizationId: string, id: string) {
  return db
    .unsafe<StudioRow & ContentRow>(
      `SELECT ${studioFields}, ${contentFields} FROM writing_posts
       WHERE organization_id = ? AND id = ?`,
      [organizationId, id],
    )
    .pipe(
      Effect.map(([row]): StudioPost | null =>
        row ? { ...studioSummary(row), ...content(row) } : null,
      ),
    );
}

export function isSlugTaken(db: SqlDatabase, organizationId: string, slug: string, id: string) {
  return db
    .unsafe<{ readonly id: string }>(
      `SELECT id FROM writing_posts
       WHERE organization_id = ? AND slug = ? AND slug <> '' AND id <> ?`,
      [organizationId, slug, id],
    )
    .pipe(Effect.map((rows) => rows.length > 0));
}

type Edit = TypeOf<typeof savePost.input>;
type Revision = Pick<StudioPost, 'id' | 'version'>;

export function save(db: SqlDatabase, org: string, edit: Edit, now: number) {
  const fields = [
    edit.slug,
    edit.title,
    edit.summary,
    edit.body,
    edit.searchTitle,
    edit.searchDescription,
    edit.previewImage,
    SyncDb.toIntBool(edit.showInSearch),
    now,
  ];
  const update = db.unsafe<Revision>(
    `UPDATE writing_posts SET slug = ?, title = ?, summary = ?, body = ?, search_title = ?,
     search_description = ?, preview_image = ?, show_in_search = ?, updated_at = ?,
     version = version + 1
     WHERE organization_id = ? AND id = ? AND version = ?
     RETURNING id, version`,
    [...fields, org, edit.id, edit.expectedVersion],
  );
  const insert = db.unsafe<Revision>(
    `INSERT INTO writing_posts (
       slug, title, summary, body, search_title, search_description, preview_image, show_in_search,
       updated_at, created_at, organization_id, id
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT DO NOTHING RETURNING id, version`,
    [...fields, now, org, edit.id],
  );
  return (edit.expectedVersion === 0 ? insert : update).pipe(Effect.map(([row]) => row));
}

export function setPublication(
  db: SqlDatabase,
  org: string,
  id: string,
  version: number,
  now: number,
  publishedAt: number | null,
) {
  return db
    .unsafe<Revision>(
      `UPDATE writing_posts SET updated_at = ?, published_at = ?,
       first_published_at = coalesce(first_published_at, ?), version = version + 1
       WHERE organization_id = ? AND id = ? AND version = ?
       RETURNING id, version`,
      [now, publishedAt, publishedAt, org, id, version],
    )
    .pipe(Effect.map(([row]) => row));
}
