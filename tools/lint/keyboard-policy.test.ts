import { expect, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dir, '../..');

async function lint(files: Record<string, string>): Promise<string[]> {
  const directory = await mkdtemp(path.join(tmpdir(), 'keyboard-rule-'));
  try {
    for (const [name, source] of Object.entries({
      'package.json': '{ "workspaces": ["apps/*", "features/*", "packages/*"] }',
      'packages/design-system/contract/keyboard-handlers.ts':
        "export const keyboardHandlers = [{ file: 'packages/design-system/ui/web/allowed.ts', kind: 'widget', reason: 'ARIA widget' }];",
      ...files,
    })) {
      await mkdir(path.dirname(path.join(directory, name)), { recursive: true });
      await writeFile(path.join(directory, name), source);
    }
    await writeFile(
      path.join(directory, 'oxlint.json'),
      JSON.stringify({
        plugins: [],
        jsPlugins: [
          {
            name: 'repo-keyboard',
            specifier: path.resolve(root, 'tools/lint/keyboard-policy.mjs'),
          },
        ],
        rules: { 'repo-keyboard/handler-registry': 'error' },
      }),
    );
    const run = Bun.spawnSync(
      [
        path.resolve(root, 'node_modules/.bin/oxlint'),
        '-c',
        'oxlint.json',
        '--format',
        'json',
        '.',
      ],
      { cwd: directory },
    );
    const result = JSON.parse(run.stdout.toString());
    return result.diagnostics
      .filter((item: { code: string }) => item.code === 'repo-keyboard(handler-registry)')
      .map(
        (item: { filename: string; labels: { span: { line: number } }[] }) =>
          `${item.filename} ${item.labels[0]?.span.line}`,
      )
      .toSorted();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test('flags undeclared keyboard handlers and allows declared widgets, tests, and non-keyboard events', async () => {
  expect(
    await lint({
      'features/notes/web/bad.ts': [
        "window.addEventListener('keydown', () => {});",
        "el.on('keyup', () => {});",
        'export const opts = { onKeyDown: () => {} };',
        "window.removeEventListener('keydown', () => {});",
        "window.addEventListener('click', () => {});",
      ].join('\n'),
      'packages/design-system/ui/web/allowed.ts': "window.addEventListener('keydown', () => {});",
      'features/notes/web/bad.test.ts': "window.addEventListener('keydown', () => {});",
    }),
  ).toEqual([
    'features/notes/web/bad.ts 1',
    'features/notes/web/bad.ts 2',
    'features/notes/web/bad.ts 3',
  ]);
});
