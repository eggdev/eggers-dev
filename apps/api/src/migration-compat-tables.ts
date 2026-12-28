import { Database as BunSqlite } from 'bun:sqlite';

export const legacyJobsMigrations = [
  ['20261201022858_init', 'packages/jobs/repo/migrations/0001_init.sql'],
  ['20261201212704_fit_technologies', 'packages/jobs/repo/migrations/0002_fit_technologies.sql'],
  [
    '20261202032719_application_tracking',
    'packages/jobs/repo/migrations/0003_application_tracking.sql',
  ],
  ['20261202043114_fit_checks', 'packages/jobs/repo/migrations/0004_fit_checks.sql'],
  ['20261202043307_discovery_sources', 'packages/jobs/repo/migrations/0005_discovery_sources.sql'],
  ['20261211182205_linkedin', 'packages/jobs/repo/migrations/0006_linkedin.sql'],
  ['20261211221946_exotic_tinkerer', 'packages/jobs/repo/migrations/0007_board_summaries.sql'],
  ['20261212043358_first_genesis', 'packages/jobs/repo/migrations/0008_board_openings_index.sql'],
  ['20261213012551_prompt_alerts', 'packages/jobs/repo/migrations/0009_prompt_alerts.sql'],
  ['20261213164437_fixed_post', 'packages/jobs/repo/migrations/0010_laya_triage.sql'],
  [
    '20261213175144_glossy_the_santerians',
    'packages/jobs/repo/migrations/0011_deep_requested_at.sql',
  ],
  ['20261213181343_unusual_the_santerians', 'packages/jobs/repo/migrations/0012_deep_attempts.sql'],
  ['20261218005242_huge_lilith', 'packages/jobs/repo/migrations/0013_career_fit_prep.sql'],
] as const;

export const activeTables = [
  'bank_agent_stats',
  'bank_certifications',
  'bank_education',
  'bank_facts',
  'bank_project_technologies',
  'bank_projects',
  'bank_roles',
  'bank_suggestions',
  'chat_days',
  'chat_questions',
  'jobs_board_index',
  'jobs_board_openings',
  'jobs_board_summaries',
  'jobs_companies',
  'jobs_company_apply_guides',
  'jobs_contacts',
  'jobs_deep_attempts',
  'jobs_dismissed',
  'jobs_fit_status',
  'jobs_fits',
  'jobs_interview_prep',
  'jobs_jobs',
  'jobs_linkedin',
  'jobs_preferences',
  'jobs_pulls',
  'jobs_resumes',
  'jobs_screened',
  'jobs_sources',
  'jobs_triage_digest',
  'profiles',
  'space_memberships',
  'spaces',
  'sync_counters',
  'sync_events',
  'sync_jobs',
  'sync_records',
  'sync_transactions',
] as const;

export const heavyModels = new Set([
  'Job',
  'Fit',
  'Resume',
  'InterviewPrep',
  'Contact',
  'JobContact',
  'BoardSummary',
  'CompanyApplyGuide',
]);

export function seedHeavyAndAuxiliaryRows(db: BunSqlite, now: number) {
  db.run(
    'INSERT INTO jobs_board_openings (organization_id, board_id, posting_id, board_url, company_name, title, department, place, workplace, posted_at, closes_at, pay, url, is_software, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      'owner',
      'board-1',
      'post-1',
      'https://boards.greenhouse.io/acme',
      'Acme',
      'Staff Engineer',
      'Core',
      'Remote',
      'Remote',
      now,
      null,
      '$200k',
      'https://acme.example/post-1',
      1,
      now,
    ],
  );
  db.run(
    'INSERT INTO jobs_board_summaries (id, organization_id, board_url, total_openings, swe_openings, newest_posted_at, newest_swe_at, workplaces, pay_summary, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      'bs-1',
      'owner',
      'https://boards.greenhouse.io/acme',
      1,
      1,
      now,
      now,
      '["Remote"]',
      '$200k',
      now,
    ],
  );
  db.run(
    'INSERT INTO jobs_fits (id, organization_id, state, problem, score, recommendation, summary, strengths, gaps, bank_version, requested_at, rated_at, technologies, stops, grade, qualifications, skills, level, gap_types, depth, confidence, deep_requested_at, role_problem, hiring_context) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      'job-1',
      'owner',
      'done',
      '',
      90,
      'Apply',
      'Strong fit',
      '[]',
      '[]',
      1,
      now,
      now,
      '[]',
      '[]',
      'A',
      '[]',
      '[]',
      'Staff',
      '[]',
      'deep',
      'high',
      now,
      '',
      '',
    ],
  );
  db.run(
    'INSERT INTO jobs_resumes (id, organization_id, state, problem, lines, bank_version, updated_at, snapshots) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ['job-1', 'owner', 'done', '', '[]', 1, now, '[]'],
  );
  db.run(
    'INSERT INTO jobs_interview_prep (id, organization_id, state, problem, role_problems, questions, hiring_manager_note, hiring_manager_fact_ids, bank_version, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['job-1', 'owner', 'done', '', '[]', '[]', '', '[]', 1, now],
  );
  db.run(
    'INSERT INTO jobs_contacts (id, organization_id, job_id, name, kind, email, profile_url, notes, last_contacted_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['c-1', 'owner', 'job-1', 'Grace', 'hiring-manager', '', '', '', null, now, now],
  );
  db.run(
    'INSERT INTO jobs_company_apply_guides (id, organization_id, company, careers_url, channel, email, subject_hint, external_url, artifacts, snippet, overrides_ats, last_checked_at, last_problem, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      'comp-1',
      'owner',
      'Acme',
      'https://acme.example/careers',
      'ats',
      '',
      '',
      '',
      '[]',
      '',
      0,
      now,
      '',
      now,
    ],
  );
  db.run(
    'INSERT INTO bank_facts (id, organization_id, project_id, text, is_private, created_at, updated_at, source, tier) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['fact-1', 'owner', 'proj-1', 'Cut p99 by 90%', 0, now, now, 'manual', 'verified'],
  );
  db.run(
    'INSERT INTO bank_project_technologies (id, organization_id, project_id, key, name, status, source, evidence, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['tech-1', 'owner', 'proj-1', 'sqlite', 'SQLite', 'used', 'manual', '', now, now],
  );
  db.run(
    'INSERT INTO bank_education (id, organization_id, school, degree, field, start, end, honors, is_private, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['edu-1', 'owner', 'State U', 'BS', 'CS', '2015', '2019', '', 0, now, now],
  );
  db.run(
    'INSERT INTO bank_certifications (id, organization_id, name, issuer, year, expires, link, is_private, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['cert-1', 'owner', 'Cloud Cert', 'Issuer', '2024', '', '', 0, now, now],
  );
  db.run('INSERT INTO chat_days (organization_id, day, questions) VALUES (?, ?, ?)', [
    'owner',
    '2026-12-22',
    1,
  ]);
  db.run('INSERT INTO chat_questions (visitor, at) VALUES (?, ?)', ['visitor-1', now]);
  db.run(
    'INSERT INTO bank_agent_stats (id, organization_id, as_of, document, written, hidden, private_keys, project_made, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['agent-stats', 'owner', '2026-12-22', '{}', '[]', '[]', '[]', 0, now],
  );
  db.run(
    'INSERT INTO bank_suggestions (id, organization_id, project_id, record_id, part, state, problem, original, text, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['sug-1', 'owner', 'proj-1', 'fact-1', 'fact', 'ready', '', 'Old', 'New', now],
  );
  db.run(
    'INSERT INTO jobs_board_index (id, organization_id, enabled, running, cursor, indexed_boards, total_boards, total_openings, swe_openings, last_run_at, cycle_started_at, cycle_finished_at, problem, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['index', 'owner', 1, 0, '', 1, 1, 1, 1, now, now, now, '', now],
  );
  db.run(
    'INSERT INTO jobs_deep_attempts (organization_id, id, job_id, requested_at) VALUES (?, ?, ?, ?)',
    ['owner', 'attempt-1', 'job-1', now],
  );
  db.run(
    'INSERT INTO jobs_dismissed (organization_id, posting_key, dismissed_at) VALUES (?, ?, ?)',
    ['owner', 'greenhouse:acme:dismissed-1', now],
  );
  db.run(
    'INSERT INTO jobs_fit_status (id, organization_id, connected, checked_at) VALUES (?, ?, ?, ?)',
    ['fit-status', 'owner', 1, now],
  );
  db.run(
    'INSERT INTO jobs_linkedin (id, organization_id, state, problem, headline, about, entries, bank_version, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['linkedin', 'owner', 'ready', '', 'Staff Engineer', 'Systems', '[]', '1', now],
  );
  db.run(
    'INSERT INTO jobs_preferences (id, organization_id, title_words, excluded_words, places, remote, left_out, updated_at, authorized_in, needs_sponsorship, pay_floor, pay_currency, workplaces, target_problems, career_direction, work_pace, target_stages, priorities) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      'preferences',
      'owner',
      '[]',
      '[]',
      '[]',
      1,
      '[]',
      now,
      '[]',
      0,
      0,
      'USD',
      '[]',
      '[]',
      '',
      '',
      '[]',
      '[]',
    ],
  );
  db.run(
    'INSERT INTO jobs_pulls (id, organization_id, running, started_at, finished_at) VALUES (?, ?, ?, ?, ?)',
    ['pull', 'owner', 0, now, now],
  );
  db.run(
    'INSERT INTO jobs_screened (organization_id, posting_key, content_hash, profile_version, decision, score, confidence, screened_at, company, title, url) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      'owner',
      'greenhouse:acme:post-1',
      'hash-1',
      'v1',
      'keep',
      8,
      90,
      now,
      'Acme',
      'Staff Engineer',
      'https://acme.example/post-1',
    ],
  );
  db.run(
    'INSERT INTO jobs_sources (id, organization_id, enabled, available, last_read_at, problem, cursor, cycle_started_at, progress, total, day, day_reads, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['hn', 'owner', 1, 1, now, '', '', now, 1, 1, '2026-12-22', 1, now],
  );
  db.run(
    'INSERT INTO jobs_triage_digest (id, organization_id, window_hours, screened_count, kept_count, rejected_count, spam_count, closest_rejected, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['triage-digest', 'owner', 24, 1, 1, 0, 0, '[]', now],
  );
  db.run(
    'INSERT INTO spaces (id, organization_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
    ['space-1', 'owner', 'Owner Space', now, now],
  );
  db.run(
    'INSERT INTO space_memberships (organization_id, space_id, user_id, joined_at) VALUES (?, ?, ?, ?)',
    ['owner', 'space-1', 'owner', now],
  );
  db.run('INSERT INTO sync_counters (organization_id, next_sync_id) VALUES (?, ?)', ['owner', 4]);
  db.run(
    'INSERT INTO sync_events (organization_id, sync_id, transaction_id, changes, groups, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    ['owner', 1, 'tx-1', '[]', '["org:owner"]', now],
  );
  db.run(
    'INSERT INTO sync_jobs (id, organization_id, name, payload, status, attempts, run_at, locked_until, last_error, created_at, finished_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ['sync-job-1', 'owner', 'jobs/pull-boards', '{}', 'done', 1, now, null, null, now, now],
  );
  db.run(
    'INSERT INTO sync_transactions (organization_id, transaction_id, sync_id, created_at) VALUES (?, ?, ?, ?)',
    ['owner', 'tx-0', 0, now],
  );
}

type SnapshotPhase = 'before' | 'after';

function normalizeSyncRecordRow(
  row: globalThis.Record<string, unknown>,
  phase: SnapshotPhase,
): globalThis.Record<string, unknown> {
  const model = String(row['model'] ?? '');
  if (!heavyModels.has(model)) {
    return row;
  }
  const expectedAfter = JSON.stringify([`jobs-server:${String(row['organization_id'] ?? '')}`]);
  if (phase === 'before' || row['groups'] === expectedAfter) {
    const { groups: _groups, ...rest } = row;
    return rest;
  }
  return row;
}

function loadJobCompanyMap(db: BunSqlite): ReadonlyMap<string, string> {
  const exists = db
    .query("SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = 'jobs_jobs'")
    .get();
  if (!exists) {
    return new Map();
  }
  const rows = db
    .query<{ organization_id: string; id: string; company_id: string }, []>(
      'SELECT organization_id, id, company_id FROM jobs_jobs',
    )
    .all();
  return new Map(rows.map((row) => [`${row.organization_id}\u0000${row.id}`, row.company_id]));
}

function normalizeTableRow(
  table: string,
  row: globalThis.Record<string, unknown>,
  phase: SnapshotPhase,
  ignoreBackfilledAlerts: boolean,
  jobCompanies: ReadonlyMap<string, string>,
): string {
  if (table === 'sync_records') {
    return JSON.stringify(normalizeSyncRecordRow(row, phase));
  }
  if (
    table === 'jobs_board_summaries' &&
    'updated_at' in row &&
    row['updated_at'] === row['checked_at']
  ) {
    const { updated_at: _updatedAt, ...rest } = row;
    return JSON.stringify(rest);
  }
  if (table === 'jobs_resumes' && 'job_id' in row && row['job_id'] === row['id']) {
    const { job_id: _jobId, ...rest } = row;
    return JSON.stringify(rest);
  }
  if (
    table === 'jobs_interview_prep' &&
    'questions_to_ask' in row &&
    row['questions_to_ask'] === '[]'
  ) {
    const { questions_to_ask: _questionsToAsk, ...rest } = row;
    return JSON.stringify(rest);
  }
  if (table === 'jobs_contacts' && 'company_id' in row) {
    const key = `${String(row['organization_id'] ?? '')}\u0000${String(row['job_id'] ?? '')}`;
    if (row['company_id'] === (jobCompanies.get(key) ?? '')) {
      const { company_id: _companyId, ...rest } = row;
      return JSON.stringify(rest);
    }
  }
  if (table === 'jobs_jobs' && ignoreBackfilledAlerts) {
    const { prompt_alerts: _promptAlerts, ...rest } = row;
    return JSON.stringify(rest);
  }
  return JSON.stringify(row);
}

function snapshotTableData(
  db: BunSqlite,
  options: { readonly phase: SnapshotPhase; readonly ignoreBackfilledAlerts?: boolean },
): globalThis.Record<string, ReadonlyArray<string>> {
  const out: globalThis.Record<string, ReadonlyArray<string>> = {};
  const jobCompanies = loadJobCompanyMap(db);
  for (const table of activeTables) {
    const exists = db
      .query("SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(table);
    if (!exists) {
      continue;
    }
    const rows = db.query<globalThis.Record<string, unknown>, []>(`SELECT * FROM "${table}"`).all();
    out[table] = rows
      .map((row) =>
        normalizeTableRow(
          table,
          row,
          options.phase,
          options.ignoreBackfilledAlerts === true,
          jobCompanies,
        ),
      )
      .toSorted();
  }
  return out;
}

/** Captures `jobs_jobs.prompt_alerts` so backfill verification confirms existing alerts survive and new ones parse cleanly. */
function snapshotJobAlerts(db: BunSqlite): ReadonlyMap<string, string> {
  const exists = db
    .query("SELECT 1 AS ok FROM sqlite_master WHERE type = 'table' AND name = 'jobs_jobs'")
    .get();
  if (!exists) {
    return new Map();
  }
  const rows = db
    .query<{ organization_id: string; id: string; prompt_alerts: string }, []>(
      "SELECT organization_id, id, prompt_alerts FROM jobs_jobs WHERE prompt_alerts IS NOT NULL AND prompt_alerts != '[]'",
    )
    .all();
  return new Map(rows.map((row) => [`${row.organization_id}\u0000${row.id}`, row.prompt_alerts]));
}

export function readSnapshotFromFile(
  filename: string,
  phase: SnapshotPhase,
  ignoreBackfilledAlerts = false,
) {
  const db = new BunSqlite(filename, { readonly: true });
  try {
    return {
      rows: snapshotTableData(db, { phase, ignoreBackfilledAlerts }),
      existingAlerts: ignoreBackfilledAlerts ? snapshotJobAlerts(db) : new Map<string, string>(),
    };
  } finally {
    db.close();
  }
}

export function assertAlertsBackfillSafe(
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>,
): void {
  for (const [key, value] of before) {
    if (after.get(key) !== value) {
      throw new Error(`Pre-existing prompt_alerts changed for job ${key}`);
    }
  }
  for (const [key, raw] of after) {
    if (before.has(key)) {
      continue;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!globalThis.Array.isArray(parsed) || parsed.length === 0) {
      throw new Error(`Backfilled prompt_alerts for job ${key} must be a non-empty JSON array`);
    }
  }
}

/** Confirms snapshot normalization still catches unrelated group corruption and wrong contact backfills. */
export function verifyCorruptionDetection(migratedCopy: string): {
  readonly projectGroupsChanged: boolean;
  readonly contactCompanyChanged: boolean;
} {
  const baseline = readSnapshotFromFile(migratedCopy, 'after', false);
  const db = new BunSqlite(migratedCopy);
  try {
    db.run("UPDATE sync_records SET groups = '[]' WHERE model = 'Project'");
    const afterGroups = snapshotTableData(db, { phase: 'after' });
    const projectGroupsChanged =
      JSON.stringify(afterGroups['sync_records']) !== JSON.stringify(baseline.rows['sync_records']);

    db.run("UPDATE jobs_contacts SET company_id = 'wrong-co'");
    const afterContact = snapshotTableData(db, { phase: 'after' });
    const contactCompanyChanged =
      JSON.stringify(afterContact['jobs_contacts']) !==
      JSON.stringify(baseline.rows['jobs_contacts']);
    return { projectGroupsChanged, contactCompanyChanged };
  } finally {
    db.close();
  }
}
