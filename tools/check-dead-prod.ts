import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import * as Values from '@tools/values';

type Workspace = { entry?: string[]; project?: string[] };
const testEntry = /(?:^|[./{,])(?:tests?|testing|spec|pw|journeys?)(?:[./},]|$)/u;

// Keep scripts, Nx targets, Vite and lint plugins as production roots. Knip's
// --production mode drops development tooling, including our validation CLIs.
export function productionWorkspace(workspace: Workspace) {
  return {
    ...workspace,
    bun: false,
    playwright: false,
    entry: [
      ...(workspace.entry ?? []).filter((entry) => !testEntry.test(entry)),
      '!**/*.{test,spec,pw,journey}.*',
    ],
    project: [...(workspace.project ?? []), '!**/*.{test,spec,pw,journey}.*', '!**/testing/**'],
  };
}

// Test-only infrastructure outside the conventional testing/ directories.
// Ignore reporting on the helpers without making them roots of the graph.
const support = [
  'apps/api/src/migration-compat-tables.ts',
  'apps/api/src/test/**',
  'features/studio/journeys/company-fixtures.ts',
  'packages/sync/runtime/database-sqlite.server.ts',
  'tools/agent-stats/fixtures.ts',
  'tools/repo-evidence-git-fixture.ts',
  'tools/github/auto-merge-fake.ts',
  'tools/github/merge-fake.ts',
  'tools/github/fake-run.ts',
  'tools/sprig/fake-world.ts',
  'tools/journeys/playwright.config.ts',
  'tools/journeys/appearance.ts',
];

export function runKnip(root: string) {
  const base = Values.fields(Bun.JSONC.parse(readFileSync(path.join(root, 'knip.jsonc'), 'utf-8')));
  const workspaces = Object.fromEntries(
    Object.entries(Values.fields(base['workspaces'])).map(([name, workspace]) => [
      name,
      productionWorkspace(Values.fields(workspace)),
    ]),
  );
  const config = {
    ...base,
    workspaces,
    ignoreExportsUsedInFile: true,
    tags: ['-internal'],
    ignore: support,
  };
  const file = path.join(tmpdir(), `.knip-production-${crypto.randomUUID()}.json`);
  try {
    writeFileSync(file, JSON.stringify(config));
    return Bun.spawnSync(
      [
        path.resolve(import.meta.dir, '../node_modules/.bin/knip'),
        '--config',
        file,
        '--include',
        'files,exports,types',
        '--no-progress',
        '--no-config-hints',
      ],
      { cwd: root },
    );
  } finally {
    rmSync(file, { force: true });
  }
}
if (import.meta.main) {
  const result = runKnip(process.cwd());
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  process.exitCode = result.exitCode;
}
