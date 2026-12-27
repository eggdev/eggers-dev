import { expect, test } from 'bun:test';

import * as CheckDb from '@tools/check-db';
import { inRepo } from '@tools/testing/in-repo';

test('numbered SQL migrations that apply cleanly pass', async () => {
  const problems = await inRepo(
    {
      'packages/demo/repo/migrations/.gitkeep': '',
      'packages/demo/repo/migrations/0001_init.sql':
        'CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, title TEXT NOT NULL);\n',
      'packages/demo/repo/migrations/0002_add_notes.sql':
        'ALTER TABLE items ADD COLUMN body TEXT;\n',
      'packages/plain/package.json': '{}',
    },
    CheckDb.checkDb,
  );
  expect(problems).toEqual([]);
});

test('non-SQL entries and duplicate migration prefixes fail with the fix', async () => {
  const problems = await inRepo(
    {
      'packages/demo/repo/migrations/.gitkeep': '',
      'packages/demo/repo/migrations/20261028120000_init/migration.sql': 'SELECT 1;',
      'packages/demo/repo/migrations/bad-name.sql': 'SELECT 1;',
      'packages/demo/repo/migrations/0001_first.sql': 'CREATE TABLE a (id TEXT PRIMARY KEY);',
      'packages/demo/repo/migrations/0001_second.sql': 'CREATE TABLE b (id TEXT PRIMARY KEY);',
    },
    CheckDb.checkDb,
  );
  expect(problems).toEqual([
    'packages/demo/repo/migrations/0001_second.sql: shares migration number 0001 with `0001_first.sql`. Give each migration a unique 4-digit prefix.',
    'packages/demo/repo/migrations/20261028120000_init: expected a numbered SQL migration file like `0001_init.sql`. Rename or remove this entry.',
    'packages/demo/repo/migrations/bad-name.sql: expected a numbered SQL migration file like `0001_init.sql`. Rename or remove this entry.',
  ]);
});

test('invalid SQL or an empty migration fails against SQLite', async () => {
  const broken = await inRepo(
    {
      'packages/demo/repo/migrations/0001_broken.sql': 'CREATE TABL broken (id TEXT);',
    },
    CheckDb.checkDb,
  );
  expect(broken).toHaveLength(1);
  expect(broken[0]).toContain(
    'packages/demo/repo/migrations/0001_broken.sql: SQLite rejected this migration',
  );

  const empty = await inRepo(
    {
      'packages/demo/repo/migrations/0001_empty.sql': '-- comment only\n',
    },
    CheckDb.checkDb,
  );
  expect(empty).toEqual([
    'packages/demo/repo/migrations/0001_empty.sql: contains no SQL statements.',
  ]);
});

test('each SELECT owns its grouping, including UNION branches and nested queries', async () => {
  const select = 'SELECT';
  const problems = await inRepo(
    {
      'packages/jobs/repo/query.ts': [
        `const broken = \`${select} json_extract(item.value, '$.name') AS name, count(*) AS total FROM skills`,
        'UNION ALL SELECT name, count(*) FROM tools GROUP BY name`;',
        `const nested = '${select} * from (${select} kind, sum(amount) from sales) group by kind';`,
        `const hidden = '${select} region, coalesce(AVG(price),0) FROM sales /* GROUP BY region */';`,
      ].join('\n'),
    },
    CheckDb.checkDb,
  );
  expect(problems).toHaveLength(3);
  expect(problems[0]).toContain('packages/jobs/repo/query.ts:1');
  expect(problems[0]).toContain('GROUP BY');
});

test('aggregates alone, constants, scalar min, windows and subqueries do not need grouping', async () => {
  const statements = [
    'SELECT count(*) AS n, max(id), 1 AS version FROM jobs',
    "SELECT 'all' AS kind, sum(cost) FROM jobs",
    "SELECT 'from,group by' AS note, sum(cost) FROM jobs",
    'SELECT name, max(a,b) FROM jobs',
    'SELECT name, count(*) OVER (PARTITION BY name) FROM jobs',
    'SELECT name, (SELECT MIN(price) FROM sales) AS low FROM jobs',
    'SELECT name FROM jobs ORDER BY COUNT(*)',
    'SELECT name, count(*) FROM jobs GROUP BY name',
  ];
  expect(
    await inRepo(
      {
        'apps/api/queries.ts': statements.map((sql) => `read(${JSON.stringify(sql)});`).join('\n'),
      },
      CheckDb.checkDb,
    ),
  ).toEqual([]);
});
