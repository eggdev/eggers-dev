CREATE TABLE writing_posts (
  organization_id TEXT NOT NULL,
  id TEXT NOT NULL,
  slug TEXT NOT NULL CHECK (slug NOT GLOB '*[^a-z0-9-]*'),
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  body TEXT NOT NULL,
  search_title TEXT NOT NULL,
  search_description TEXT NOT NULL,
  preview_image TEXT NOT NULL,
  show_in_search INTEGER NOT NULL CHECK (show_in_search IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  published_at INTEGER,
  first_published_at INTEGER,
  version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
  PRIMARY KEY (organization_id, id),
  CHECK (published_at IS NULL OR (first_published_at IS NOT NULL AND slug <> ''))
);

CREATE UNIQUE INDEX writing_posts_org_slug ON writing_posts (organization_id, slug)
  WHERE slug <> '';

CREATE INDEX writing_posts_org_published ON writing_posts (organization_id, published_at DESC, slug)
  WHERE published_at IS NOT NULL;

CREATE INDEX writing_posts_org_updated ON writing_posts (organization_id, updated_at DESC, id);
