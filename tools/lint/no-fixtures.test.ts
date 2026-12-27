import { expect, test } from 'bun:test';
import path from 'node:path';

import * as LintImports from '@tools/testing/lint-imports';

const root = path.resolve(import.meta.dir, '../..');

/** Lints a fake repository with `repo-components/no-fixtures` alone, and lists `file` for each finding. */
async function lint(files: Record<string, string>): Promise<string[]> {
  const diagnostics = await LintImports.runOxlint(
    {
      'package.json': '{"workspaces":["apps/*","features/*","packages/*"]}',
      'oxlint.json': JSON.stringify({
        plugins: [],
        jsPlugins: [
          {
            name: 'repo-components',
            specifier: path.resolve(root, 'tools/lint/component-policy.mjs'),
          },
        ],
        rules: { 'repo-components/no-fixtures': 'error' },
      }),
      ...files,
    },
    { cwd: true, config: 'oxlint.json' },
  );
  return diagnostics.map((item) => item.filename).toSorted();
}

test('no-fixtures lets tests, the gallery, journeys and fixtures load sample data, and nothing else', async () => {
  const load =
    "import { app } from '@repo/design-system/fixtures/agent-apps';\nexport const diary = app('diary');\n";
  expect(
    await lint({
      'packages/design-system/fixtures/agent-apps.ts': 'export const app = (id) => id;\n',
      'packages/design-system/fixtures/more.ts': load,
      'packages/design-system/ui/web/block-agent-gallery.ts': load,
      'packages/design-system/ui/web/block-agent-gallery.test.ts': load,
      'packages/application/ui/gallery-agents.ts': load,
      'apps/web/src/gallery-block-agent-gallery.ts': load,
      'apps/web/src/app.ts': load,
      'features/notes/web/notes-screen.ts':
        "export const later = () => import('@repo/design-system/fixtures/agent-apps');\n",
      'features/notes/journeys/notes.journey.ts': load,
      'packages/journeys/testing/seed.ts': load,
    }),
  ).toEqual([
    'apps/web/src/app.ts',
    'features/notes/web/notes-screen.ts',
    'packages/design-system/ui/web/block-agent-gallery.ts',
  ]);
});
