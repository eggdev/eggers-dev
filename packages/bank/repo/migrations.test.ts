import { Database as SqliteDatabase } from 'bun:sqlite';
import { expect, test } from 'bun:test';

import { migrations } from '@repo/bank/repo/migrations';

/*
 * A row stored before a migration reads as the migration means once it runs.
 */

/** A database in memory with the migrations before `name` run, and a function that runs the rest. */
function migratedUpTo(name: keyof typeof migrations) {
  const db = new SqliteDatabase(':memory:');
  const names = Object.keys(migrations).toSorted();
  const run = (each: string) => {
    for (const statement of migrations[each as keyof typeof migrations].split(
      '--> statement-breakpoint',
    )) {
      db.run(statement);
    }
  };
  const position = names.indexOf(name);
  expect(position).toBeGreaterThan(0);
  for (const each of names.slice(0, position)) {
    run(each);
  }
  const rest = () => {
    for (const each of names.slice(position)) {
      run(each);
    }
  };
  return { db, rest };
}

test('a role row stored before the kind column reads as a job once the migration runs', () => {
  const { db, rest } = migratedUpTo('20261202202955_role_kind');
  db.run(
    "INSERT INTO bank_roles (id, organization_id, employer, created_at, updated_at) VALUES ('r-old', 'org', 'Quillfeather Systems', 0, 0)",
  );
  rest();
  expect(db.query('SELECT kind FROM bank_roles').all()).toEqual([{ kind: 'job' }]);
  db.close();
});

test("a fact row stored before the source column reads as the owner's once the migration runs", () => {
  const { db, rest } = migratedUpTo('20261208211952_agent_stats');
  db.run(
    "INSERT INTO bank_facts (id, organization_id, project_id, text, created_at, updated_at) VALUES ('f-old', 'org', 'p', 'Cut build time by 40%', 0, 0)",
  );
  rest();
  expect(db.query('SELECT source FROM bank_facts').all()).toEqual([{ source: 'owner' }]);
  db.close();
});

test('a role and a fact stored before the resume marks read as not marked once the migration runs', () => {
  const { db, rest } = migratedUpTo('20261210151615_resume_meta');
  db.run(
    "INSERT INTO bank_roles (id, organization_id, employer, created_at, updated_at) VALUES ('r-old', 'org', 'OpenSlate', 0, 0)",
  );
  db.run(
    "INSERT INTO bank_facts (id, organization_id, project_id, text, created_at, updated_at) VALUES ('f-old', 'org', 'p', 'Cut build time by 40%', 0, 0)",
  );
  rest();
  expect(db.query('SELECT resume_role, employer FROM bank_roles').all()).toEqual([
    { resume_role: '', employer: 'OpenSlate' },
  ]);
  expect(db.query('SELECT tier, text FROM bank_facts').all()).toEqual([
    { tier: '', text: 'Cut build time by 40%' },
  ]);
  db.close();
});
