import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Only drizzle-kit writes migrations, for SQLite. For each package with a
 * `drizzle.config.ts`, this check rejects:
 *
 * - a config whose dialect is not `sqlite`: the Durable Object holds every
 *   table in SQLite
 * - a schema change with no migration, from `drizzle-kit check`
 * - an entry in `repo/migrations/` that drizzle-kit did not write: each one is
 *   a `<14-digit timestamp>_<name>/` folder with `migration.sql` and
 *   `snapshot.json`, and nothing else
 * - a `repo/migrations.ts` that does not import the `migration.sql` of each
 *   folder, or imports anything else. A Worker has no file system, so a
 *   migration that this file leaves out never reaches the bundle.
 *
 * See docs/contributing/setup/migrations.md.
 */
const folderName = /^\d{14}_[a-z0-9_]+$/u;
const generatedFiles = ['migration.sql', 'snapshot.json'];

/** Each `packages/*` folder with a drizzle-kit config. */
export function databasePackages(root: string): Array<string> {
  const packages = path.join(root, 'packages');
  if (!existsSync(packages)) {
    return [];
  }
  return readdirSync(packages, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `packages/${entry.name}`)
    .filter((folder) => existsSync(path.join(root, folder, 'drizzle.config.ts')))
    .toSorted();
}

/** The entries in one package's migrations folder that drizzle-kit did not write. */
export function layoutProblems(root: string, folder: string): Array<string> {
  const migrations = path.join(root, folder, 'repo', 'migrations');
  if (!existsSync(migrations)) {
    return [`${folder}/repo/migrations/ is missing. Restore it with a \`.gitkeep\`.`];
  }
  const problems: Array<string> = [];
  for (const entry of readdirSync(migrations, { withFileTypes: true }).toSorted((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    const where = `${folder}/repo/migrations/${entry.name}`;
    if (entry.name === '.gitkeep') {
      continue;
    }
    if (!entry.isDirectory() || !folderName.test(entry.name)) {
      problems.push(
        `${where}: drizzle-kit did not write this. Delete it, change \`repo/schema.ts\`, and run \`mise exec -- bun nx run @repo/<package>:db-generate\`.`,
      );
      continue;
    }
    const files = readdirSync(path.join(migrations, entry.name)).toSorted();
    if (files.join(',') !== generatedFiles.join(',')) {
      problems.push(
        `${where}: holds ${files.join(', ') || 'nothing'}, but drizzle-kit writes only ${generatedFiles.join(' and ')}. Restore the folder from main, or generate a new migration.`,
      );
    }
  }
  return problems;
}

/** A config that does not say `dialect: 'sqlite'`. */
export function dialectProblems(root: string, folder: string): Array<string> {
  const config = readFileSync(path.join(root, folder, 'drizzle.config.ts'), 'utf-8');
  return /dialect:\s*['"]sqlite['"]/u.test(config)
    ? []
    : [
        `${folder}/drizzle.config.ts: set \`dialect: 'sqlite'\`. Every table lives in the SQLite of the Durable Object.`,
      ];
}

/** The migration folders of a package, oldest first. */
const migrationFolders = (root: string, folder: string) =>
  readdirSync(path.join(root, folder, 'repo', 'migrations'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && folderName.test(entry.name))
    .map((entry) => entry.name)
    .toSorted();

/**
 * What `repo/migrations.ts` gets wrong: it must import the `migration.sql` of
 * each migration folder, and nothing else.
 */
export function bundleProblems(root: string, folder: string): Array<string> {
  const file = `${folder}/repo/migrations.ts`;
  const name = path.basename(folder);
  const wanted = migrationFolders(root, folder).map(
    (migration) => `@repo/${name}/repo/migrations/${migration}/migration.sql`,
  );
  const fix = `It imports each \`migration.sql\` as text, \`import <name> from '@repo/${name}/repo/migrations/<folder>/migration.sql'\`, and exports them by folder name in \`migrations\`.`;
  if (!existsSync(path.join(root, file))) {
    return [`${file} is missing. ${fix}`];
  }
  const text = readFileSync(path.join(root, file), 'utf-8');
  const imported = [...text.matchAll(/^import\s(?:[^'"]*?\sfrom\s)?['"]([^'"]+)['"]/gmu)].map(
    (match) => match[1] ?? '',
  );
  return [
    ...wanted
      .filter((specifier) => !imported.includes(specifier))
      .map(
        (specifier) => `${file}: does not import ${specifier}, so the Worker never runs it. ${fix}`,
      ),
    ...imported
      .filter((specifier) => !wanted.includes(specifier))
      .map(
        (specifier) =>
          `${file}: imports ${specifier}, but it imports only the migrations of \`repo/migrations/\`. ${fix}`,
      ),
  ];
}

type CheckOutput = {
  status?: string;
  warnings?: Array<{ kind?: string; message?: string }>;
  errors?: Array<{ message?: string }>;
  statements?: Array<unknown>;
};

/** Runs drizzle-kit in a package with JSON output, and reads its last line. */
function drizzleKit(root: string, folder: string, args: Array<string>) {
  const run = Bun.spawnSync([path.join(root, 'node_modules/.bin/drizzle-kit'), ...args], {
    cwd: path.join(root, folder),
  });
  const text = run.stdout.toString().trim();
  try {
    const output: CheckOutput = JSON.parse(text.split('\n').at(-1) ?? '');
    return { output };
  } catch {
    return {
      failed: `${folder}: drizzle-kit ${args[0]} failed. ${run.stderr.toString().trim() || text}`,
    };
  }
}

/**
 * What drizzle-kit says about one package, as problems. `check` reads the
 * migrations folder. For SQLite it does not compare the schema with the
 * migrations, so a dry run of `generate` does: any statement it plans is a
 * schema change with no migration.
 */
export function drizzleProblems(root: string, folder: string): Array<string> {
  const fix = `Run \`mise exec -- bun nx run @repo/${path.basename(folder)}:db-generate\`, and commit the migration.`;
  const checked = drizzleKit(root, folder, ['check', '--output', 'json']);
  if (checked.failed !== undefined) {
    return [checked.failed];
  }
  const found = [...(checked.output.warnings ?? []), ...(checked.output.errors ?? [])].map(
    (note) => `${folder}: ${note.message ?? 'drizzle-kit check found a problem.'} ${fix}`,
  );
  if (checked.output.status !== 'ok' && !found.length) {
    found.push(`${folder}: drizzle-kit check returned \`${checked.output.status}\`.`);
  }
  if (found.length) {
    return found;
  }
  const planned = drizzleKit(root, folder, ['generate', '--explain', '--output', 'json']);
  if (planned.failed !== undefined) {
    return [planned.failed];
  }
  const statements = planned.output.statements?.length ?? 0;
  if (planned.output.status === 'no_changes' || statements === 0) {
    return [];
  }
  const newest = migrationFolders(root, folder).at(-1);
  return [
    `${folder}: The schema differs from the migrations${newest ? `. The newest migration is ${newest}` : ''}, by ${statements} statement${statements === 1 ? '' : 's'}. ${fix}`,
  ];
}

export function checkDb(root: string): Array<string> {
  return databasePackages(root).flatMap((folder) => {
    const config = dialectProblems(root, folder);
    if (config.length) {
      return config;
    }
    const layout = layoutProblems(root, folder);
    if (layout.length) {
      return layout;
    }
    return [...bundleProblems(root, folder), ...drizzleProblems(root, folder)];
  });
}

if (import.meta.main) {
  const problems = checkDb(process.cwd());
  if (problems.length) {
    console.error(
      [
        `Database check failed (${problems.length}).`,
        'Only drizzle-kit writes migrations. See docs/contributing/setup/migrations.md.',
        '',
        ...problems,
      ].join('\n'),
    );
    process.exitCode = 1;
  } else {
    console.log('Each schema matches its migrations, and drizzle-kit wrote each migration.');
  }
}
