-- Legacy resumes use the job ID as their primary key and summaries use checked_at
-- as their update timestamp. Preserve those values and expose aliases for indexing.
ALTER TABLE jobs_resumes ADD COLUMN job_id TEXT GENERATED ALWAYS AS (id) VIRTUAL;
ALTER TABLE jobs_board_summaries ADD COLUMN updated_at INTEGER GENERATED ALWAYS AS (checked_at) VIRTUAL;
ALTER TABLE jobs_contacts ADD COLUMN company_id TEXT NOT NULL DEFAULT '';

UPDATE jobs_contacts
SET company_id = coalesce((
  SELECT company_id FROM jobs_jobs
  WHERE jobs_jobs.organization_id = jobs_contacts.organization_id AND jobs_jobs.id = jobs_contacts.job_id
), '');

CREATE TRIGGER IF NOT EXISTS jobs_contacts_set_company_insert AFTER INSERT ON jobs_contacts
BEGIN
  UPDATE jobs_contacts SET company_id = coalesce((
    SELECT company_id FROM jobs_jobs WHERE organization_id = new.organization_id AND id = new.job_id
  ), '') WHERE organization_id = new.organization_id AND id = new.id;
END;

CREATE TRIGGER IF NOT EXISTS jobs_contacts_set_company_update AFTER UPDATE OF job_id ON jobs_contacts
WHEN new.job_id IS NOT old.job_id
BEGIN
  UPDATE jobs_contacts SET company_id = coalesce((
    SELECT company_id FROM jobs_jobs WHERE organization_id = new.organization_id AND id = new.job_id
  ), '') WHERE organization_id = new.organization_id AND id = new.id;
END;

CREATE TRIGGER IF NOT EXISTS jobs_contacts_set_company_job AFTER UPDATE OF company_id ON jobs_jobs
WHEN new.company_id IS NOT old.company_id
BEGIN
  UPDATE jobs_contacts SET company_id = new.company_id
  WHERE organization_id = new.organization_id AND job_id = new.id;
END;

CREATE INDEX IF NOT EXISTS jobs_jobs_org_stage_found ON jobs_jobs (organization_id, stage, found_at DESC);
CREATE INDEX IF NOT EXISTS jobs_jobs_company ON jobs_jobs (organization_id, company_id);
CREATE INDEX IF NOT EXISTS jobs_jobs_org_posting ON jobs_jobs (organization_id, posting_key);
CREATE INDEX IF NOT EXISTS jobs_fits_org_score_recommendation ON jobs_fits (organization_id, score DESC, recommendation);
CREATE INDEX IF NOT EXISTS jobs_resumes_org_job ON jobs_resumes (organization_id, job_id);
CREATE INDEX IF NOT EXISTS jobs_board_openings_org_board_checked ON jobs_board_openings (organization_id, board_id, checked_at DESC);
CREATE INDEX IF NOT EXISTS jobs_board_openings_org_swe_posted_desc ON jobs_board_openings (organization_id, is_software, posted_at DESC);
CREATE INDEX IF NOT EXISTS jobs_board_summaries_org_updated ON jobs_board_summaries (organization_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS jobs_contacts_org_company ON jobs_contacts (organization_id, company_id);

CREATE VIRTUAL TABLE IF NOT EXISTS jobs_jobs_fts USING fts5(
  organization_id UNINDEXED, job_id UNINDEXED, title, company, place, posting
);
CREATE VIRTUAL TABLE IF NOT EXISTS jobs_board_openings_fts USING fts5(
  organization_id UNINDEXED, board_id UNINDEXED, posting_id UNINDEXED, title, company_name, department, place, workplace
);

INSERT INTO jobs_jobs_fts (rowid, organization_id, job_id, title, company, place, posting)
SELECT rowid, organization_id, id, title, company, place, posting FROM jobs_jobs;
INSERT INTO jobs_board_openings_fts (rowid, organization_id, board_id, posting_id, title, company_name, department, place, workplace)
SELECT rowid, organization_id, board_id, posting_id, title, company_name, department, place, workplace FROM jobs_board_openings;

CREATE TRIGGER IF NOT EXISTS jobs_jobs_fts_insert AFTER INSERT ON jobs_jobs
BEGIN
  INSERT INTO jobs_jobs_fts (rowid, organization_id, job_id, title, company, place, posting)
  VALUES (new.rowid, new.organization_id, new.id, new.title, new.company, new.place, new.posting);
END;
CREATE TRIGGER IF NOT EXISTS jobs_jobs_fts_update AFTER UPDATE OF organization_id, id, title, company, place, posting ON jobs_jobs
WHEN (new.organization_id, new.id, new.title, new.company, new.place, new.posting)
  IS NOT (old.organization_id, old.id, old.title, old.company, old.place, old.posting)
BEGIN
  DELETE FROM jobs_jobs_fts WHERE rowid = old.rowid;
  INSERT INTO jobs_jobs_fts (rowid, organization_id, job_id, title, company, place, posting)
  VALUES (new.rowid, new.organization_id, new.id, new.title, new.company, new.place, new.posting);
END;
CREATE TRIGGER IF NOT EXISTS jobs_jobs_fts_delete AFTER DELETE ON jobs_jobs
BEGIN
  DELETE FROM jobs_jobs_fts WHERE rowid = old.rowid;
END;

CREATE TRIGGER IF NOT EXISTS jobs_board_openings_fts_insert AFTER INSERT ON jobs_board_openings
BEGIN
  INSERT INTO jobs_board_openings_fts (rowid, organization_id, board_id, posting_id, title, company_name, department, place, workplace)
  VALUES (new.rowid, new.organization_id, new.board_id, new.posting_id, new.title, new.company_name, new.department, new.place, new.workplace);
END;
CREATE TRIGGER IF NOT EXISTS jobs_board_openings_fts_update AFTER UPDATE OF organization_id, board_id, posting_id, title, company_name, department, place, workplace ON jobs_board_openings
WHEN (new.organization_id, new.board_id, new.posting_id, new.title, new.company_name, new.department, new.place, new.workplace)
  IS NOT (old.organization_id, old.board_id, old.posting_id, old.title, old.company_name, old.department, old.place, old.workplace)
BEGIN
  DELETE FROM jobs_board_openings_fts WHERE rowid = old.rowid;
  INSERT INTO jobs_board_openings_fts (rowid, organization_id, board_id, posting_id, title, company_name, department, place, workplace)
  VALUES (new.rowid, new.organization_id, new.board_id, new.posting_id, new.title, new.company_name, new.department, new.place, new.workplace);
END;
CREATE TRIGGER IF NOT EXISTS jobs_board_openings_fts_delete AFTER DELETE ON jobs_board_openings
BEGIN
  DELETE FROM jobs_board_openings_fts WHERE rowid = old.rowid;
END;
