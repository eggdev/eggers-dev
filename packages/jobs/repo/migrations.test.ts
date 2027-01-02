import { expect, test } from 'bun:test';

import { migrations } from '@repo/jobs/repo/migrations';
import * as Server from '@repo/jobs/runtime/server.server';
import * as DatabaseModule from '@repo/sync/service/database';
import * as Migrations from '@repo/sync/service/migrations';
import * as Database3 from '@repo/sync/testing/database';
import { Effect } from 'effect';

test('a legacy jobs database upgrades in place, backfills FTS, and retains every sync record', async () => {
  const data = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* DatabaseModule.Database;
      const legacy = migrations.flatMap(({ legacyName, sql }) =>
        legacyName ? [{ name: legacyName, sql }] : [],
      );
      yield* Migrations.migratePackage(db, 'jobs', legacy);
      yield* db.unsafe(`INSERT INTO jobs_jobs (organization_id, id, company, title, source, found_at, updated_at, company_id)
      VALUES ('a', 'job', 'Fernwick', 'Robotics engineer', 'typed', 12345, 45678, 'watch')`);
      yield* db.unsafe(`INSERT INTO jobs_resumes (organization_id, id, state, updated_at)
      VALUES ('a', 'job', 'ready', 12345)`);
      yield* db.unsafe(`INSERT INTO jobs_interview_prep (organization_id, id, state, updated_at)
      VALUES ('a', 'job', 'ready', 12345)`);
      yield* db.unsafe(`INSERT INTO jobs_contacts (organization_id, id, job_id, created_at, updated_at)
      VALUES ('a', 'contact', 'job', 12345, 45678)`);
      yield* db.unsafe(`INSERT INTO jobs_board_summaries (organization_id, id, board_url, checked_at)
      VALUES ('a', 'greenhouse:fernwick', 'https://example.org', 12345)`);
      yield* db.unsafe(`INSERT INTO jobs_board_openings (organization_id, board_id, posting_id, board_url, title, checked_at)
      VALUES ('a', 'greenhouse:fernwick', 'posting', 'https://example.org', 'Data engineer', 12345)`);
      yield* db.unsafe(`INSERT INTO sync_records (organization_id, record_id, model, groups, sync_id, data, deleted)
      VALUES ('a', 'job', 'Job', '["org:a"]', 1, '{"id":"job"}', 0),
             ('a', 'contact', 'JobContact', '["org:a"]', 2, null, 1),
             ('a', 'directory', 'BoardIndex', '["org:a"]', 3, '{"id":"directory"}', 0)`);

      yield* Server.migrateJobs(db);
      yield* Server.migrateJobs(db);
      const job = yield* db.unsafe(
        "SELECT job_id FROM jobs_jobs_fts WHERE jobs_jobs_fts MATCH 'robotics'",
      );
      const board = yield* db.unsafe(
        "SELECT posting_id FROM jobs_board_openings_fts WHERE jobs_board_openings_fts MATCH 'data'",
      );
      const contact = yield* db.unsafe("SELECT company_id FROM jobs_contacts WHERE id = 'contact'");
      const resume = yield* db.unsafe(
        "SELECT job_id, updated_at, line_edit FROM jobs_resumes WHERE id = 'job'",
      );
      const prep = yield* db.unsafe(
        "SELECT questions_to_ask FROM jobs_interview_prep WHERE id = 'job'",
      );
      const summary = yield* db.unsafe(
        "SELECT updated_at FROM jobs_board_summaries WHERE id = 'greenhouse:fernwick'",
      );
      const records = yield* db.unsafe(
        'SELECT groups, data, deleted FROM sync_records ORDER BY sync_id',
      );
      yield* db.unsafe(
        "UPDATE jobs_jobs SET title = 'Platform engineer', company_id = 'renamed' WHERE id = 'job'",
      );
      yield* db.unsafe("DELETE FROM jobs_board_openings WHERE posting_id = 'posting'");
      const updatedJob = yield* db.unsafe(
        "SELECT job_id FROM jobs_jobs_fts WHERE jobs_jobs_fts MATCH 'platform'",
      );
      const staleJob = yield* db.unsafe(
        "SELECT job_id FROM jobs_jobs_fts WHERE jobs_jobs_fts MATCH 'robotics'",
      );
      const removedBoard = yield* db.unsafe(
        "SELECT posting_id FROM jobs_board_openings_fts WHERE jobs_board_openings_fts MATCH 'data'",
      );
      const updatedContact = yield* db.unsafe(
        "SELECT company_id FROM jobs_contacts WHERE id = 'contact'",
      );
      const applied = yield* db.unsafe<{ name: string }>(
        'SELECT name FROM __migrations_jobs ORDER BY name',
      );
      return {
        job,
        board,
        contact,
        resume,
        prep,
        summary,
        records,
        updatedJob,
        staleJob,
        removedBoard,
        updatedContact,
        applied,
      };
    }).pipe(Effect.provide(Database3.DatabaseTest())),
  );

  expect(data.applied).toHaveLength(20);
  expect(data.applied.map((row) => row.name)).toContain('20261221200155_nervous_shooting_star');
  expect(data.applied.map((row) => row.name)).toContain('0016_perf_indexes');
  expect(data.applied.map((row) => row.name)).toContain('0016_backfill_prompt_alerts');
  expect(data.applied.map((row) => row.name)).toContain('0017_interview_prep_questions_to_ask');
  expect(data.applied.map((row) => row.name)).toContain('0017_server_side_sync_groups');
  expect(data.applied.map((row) => row.name)).toContain('0018_resume_line_edits');
  expect(data.job).toEqual([{ job_id: 'job' }]);
  expect(data.board).toEqual([{ posting_id: 'posting' }]);
  expect(data.contact).toEqual([{ company_id: 'watch' }]);
  expect(data.updatedContact).toEqual([{ company_id: 'renamed' }]);
  expect(data.resume).toEqual([{ job_id: 'job', updated_at: 12_345, line_edit: null }]);
  expect(data.prep).toEqual([{ questions_to_ask: '[]' }]);
  expect(data.summary).toEqual([{ updated_at: 12_345 }]);
  expect(data.records).toEqual([
    { groups: '["jobs-server:a"]', data: '{"id":"job"}', deleted: 0 },
    { groups: '["jobs-server:a"]', data: null, deleted: 1 },
    { groups: '["org:a"]', data: '{"id":"directory"}', deleted: 0 },
  ]);
  expect(data.updatedJob).toEqual([{ job_id: 'job' }]);
  expect(data.staleJob).toEqual([]);
  expect(data.removedBoard).toEqual([]);
});
