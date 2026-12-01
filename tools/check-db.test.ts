import { expect, test } from 'bun:test';
import { readdir, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { bundleProblems, checkDb } from '@tools/check-db';
import { inRepo } from '@tools/testing/in-repo';

const repoRoot = path.resolve(import.meta.dir, '..');
const config = [
  "import { defineConfig } from 'drizzle-kit';",
  '',
  "export default defineConfig({ dialect: 'sqlite', schema: './repo/schema.ts', out: './repo/migrations' });",
  '',
].join('\n');
const schema = (columns: string) =>
  [
    "import { sqliteTable, text } from 'drizzle-orm/sqlite-core';",
    '',
    `export const items = sqliteTable('items', { id: text('id').primaryKey().notNull()${columns} });`,
    '',
  ].join('\n');

/** The fix that check-db names for the `repo/migrations.ts` of a package. */
const fix = (name: string) =>
  `It imports each \`migration.sql\` as text, \`import <name> from '@repo/${name}/repo/migrations/<folder>/migration.sql'\`, and exports them by folder name in \`migrations\`.`;

/** A `repo/migrations.ts` that imports each of `folders`, as the package keeps it. */
const bundle = (folders: ReadonlyArray<string>) =>
  [
    ...folders.map(
      (folder, index) =>
        `import m${index} from '@repo/demo/repo/migrations/${folder}/migration.sql';`,
    ),
    '',
    `export const migrations = { ${folders.map((folder, index) => `'${folder}': m${index}`).join(', ')} };`,
    '',
  ].join('\n');

test('a config for another database fails with the fix', async () => {
  const problems = await inRepo(
    {
      'packages/demo/drizzle.config.ts': config.replace("'sqlite'", "'mysql'"),
      'packages/demo/repo/migrations/.gitkeep': '',
    },
    checkDb,
  );
  expect(problems).toEqual([
    "packages/demo/drizzle.config.ts: set `dialect: 'sqlite'`. Every table lives in the SQLite of the Durable Object.",
  ]);
});

test('a migration that repo/migrations.ts leaves out, or an import of anything else, fails with the fix', async () => {
  const folders = ['20261028120000_init', '20261029120000_more'];
  const problems = await inRepo(
    {
      'packages/demo/drizzle.config.ts': config,
      [`packages/demo/repo/migrations/${folders[0]}/migration.sql`]: 'select 1;',
      [`packages/demo/repo/migrations/${folders[0]}/snapshot.json`]: '{}',
      [`packages/demo/repo/migrations/${folders[1]}/migration.sql`]: 'select 1;',
      [`packages/demo/repo/migrations/${folders[1]}/snapshot.json`]: '{}',
      'packages/demo/repo/migrations.ts': `import extra from '@repo/demo/repo/extra.sql';\n${bundle(folders.slice(0, 1))}`,
      'packages/bare/drizzle.config.ts': config,
      'packages/bare/repo/migrations/.gitkeep': '',
    },
    (root) => [...bundleProblems(root, 'packages/demo'), ...bundleProblems(root, 'packages/bare')],
  );
  expect(problems).toEqual([
    `packages/demo/repo/migrations.ts: does not import @repo/demo/repo/migrations/${folders[1]}/migration.sql, so the Worker never runs it. ${fix('demo')}`,
    `packages/demo/repo/migrations.ts: imports @repo/demo/repo/extra.sql, but it imports only the migrations of \`repo/migrations/\`. ${fix('demo')}`,
    `packages/bare/repo/migrations.ts is missing. ${fix('bare')}`,
  ]);
});

test('a hand-written migration or a changed folder fails with the fix', async () => {
  const problems = await inRepo(
    {
      'packages/demo/drizzle.config.ts': config,
      'packages/demo/repo/migrations/0001_init.sql': 'select 1;',
      'packages/demo/repo/migrations/20261028120000_init/migration.sql': 'select 1;',
      'packages/demo/repo/migrations/20261028120000_init/notes.md': 'extra',
      'packages/demo/repo/migrations/20261028120000_init/snapshot.json': '{}',
      'packages/demo/repo/migrations/.gitkeep': '',
      'packages/plain/package.json': '{}',
    },
    checkDb,
  );
  expect(problems).toEqual([
    'packages/demo/repo/migrations/0001_init.sql: drizzle-kit did not write this. Delete it, change `repo/schema.ts`, and run `mise exec -- bun nx run @repo/<package>:db-generate`.',
    'packages/demo/repo/migrations/20261028120000_init: holds migration.sql, notes.md, snapshot.json, but drizzle-kit writes only migration.sql and snapshot.json. Restore the folder from main, or generate a new migration.',
  ]);
});

// Each claim needs its own drizzle-kit run: generate, check, check, generate,
// check. Each run starts a process that loads the TypeScript config, about
// 0.3 s on an idle machine. On one busy core it measured 1.4 to 2 s each, 8.2 s
// in all, past bun's 5 s default (CI run 41198473156). 30 s leaves room for a
// loaded CI runner.
const drizzleRunsTimeoutMs = 30_000;

test(
  'a schema change with no migration fails, and passes once drizzle-kit writes one',
  async () => {
    const results = await inRepo(
      {
        'packages/demo/drizzle.config.ts': config,
        'packages/demo/repo/schema.ts': schema(''),
        'packages/demo/repo/migrations/.gitkeep': '',
      },
      async (root) => {
        await symlink(path.join(repoRoot, 'node_modules'), path.join(root, 'node_modules'));
        const migrations = path.join(root, 'packages/demo/repo/migrations');
        // drizzle-kit writes the folder, and the package imports it in repo/migrations.ts.
        const generate = async () => {
          Bun.spawnSync([path.join(root, 'node_modules/.bin/drizzle-kit'), 'generate'], {
            cwd: path.join(root, 'packages/demo'),
          });
          const entries = await readdir(migrations);
          const folders = entries.filter((name) => name !== '.gitkeep').toSorted();
          await writeFile(`${migrations}.ts`, bundle(folders));
        };
        await generate();
        const clean = checkDb(root);
        await writeFile(
          path.join(root, 'packages/demo/repo/schema.ts'),
          schema(", title: text('title')"),
        );
        const changed = checkDb(root);
        await generate();
        return { clean, changed, regenerated: checkDb(root) };
      },
    );
    expect(results.clean).toEqual([]);
    expect(results.changed).toHaveLength(1);
    expect(results.changed[0]).toStartWith(
      'packages/demo: The schema differs from the migrations.',
    );
    expect(results.changed[0]).toEndWith(
      'Run `mise exec -- bun nx run @repo/demo:db-generate`, and commit the migration.',
    );
    expect(results.regenerated).toEqual([]);
  },
  drizzleRunsTimeoutMs,
);
