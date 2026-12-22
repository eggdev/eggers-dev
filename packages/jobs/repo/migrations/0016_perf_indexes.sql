CREATE INDEX IF NOT EXISTS jobs_board_openings_org_url
  ON jobs_board_openings (organization_id, url);
CREATE INDEX IF NOT EXISTS jobs_board_openings_org_closes_swe
  ON jobs_board_openings (organization_id, closes_at, is_software);
CREATE INDEX IF NOT EXISTS jobs_board_openings_org_board_company_closes
  ON jobs_board_openings (organization_id, board_id, company_name, closes_at);
CREATE INDEX IF NOT EXISTS jobs_jobs_org_found
  ON jobs_jobs (organization_id, found_at DESC);
CREATE INDEX IF NOT EXISTS jobs_jobs_org_stage_updated
  ON jobs_jobs (organization_id, stage, updated_at DESC);
