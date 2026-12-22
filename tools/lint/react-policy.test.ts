import { beforeAll, expect, test } from 'bun:test';
import path from 'node:path';

import * as ReactPolicy from '@tools/lint/react-policy.mjs';
import * as LintImports from '@tools/testing/lint-imports';

const root = path.resolve(import.meta.dir, '../..');
const host = 'apps/app/native/host.ts';

const everyWay = [
  "import { useState } from 'react';",
  "import type { ReactNode } from 'react';",
  "import 'react-dom/client';",
  "export { View } from 'react-native';",
  "export * from 'react-native-web';",
  "export const load = () => import('one');",
  "export type Config = typeof import('vxrn');",
  "import css = require('nativewind');",
  "export const sheet = require('react-native-css');",
  "export const where = require.resolve('@rn-primitives/slot');",
].join('\n');

const hostSource = "import { TurboModuleRegistry } from 'react-native';\nimport 'react';";

let all: string[] = [];

const only = (...files: ReadonlyArray<string>) => {
  const wanted = new Set(files);
  return all.filter((line) => wanted.has(line.split(' ')[0] ?? ''));
};

beforeAll(async () => {
  const diagnostics = await LintImports.runOxlint(
    {
      'oxlint.json': JSON.stringify({
        plugins: [],
        jsPlugins: [
          { name: 'repo-react', specifier: path.resolve(root, 'tools/lint/react-policy.mjs') },
        ],
        rules: { 'repo-react/no-react': ['error', { reactNative: [host] }] },
      }),
      'tools/build.ts': everyWay,
      'features/notes/ui/card.ts': everyWay,
      [host]: hostSource,
      'apps/app/native/screen.ts': hostSource,
      'packages/design-system/ui/svg.ts': [
        "import type { SvgProps } from 'react-native-svg';",
        "import { Native } from '@effect/ui-native';",
        "import { once } from 'one-time';",
        "import { reactive } from 'reactivity';",
        'export const x = [Native, once, reactive];',
        'export type Y = SvgProps;',
      ].join('\n'),
    },
    { config: 'oxlint.json', cwd: true },
  );
  all = diagnostics
    .filter((item) => item.code === 'repo-react(no-react)')
    .map((item) => `${item.filename} ${item.labels[0]?.span.line}`)
    .toSorted();
});

test('each way to import React or a package built on it fails, in any file', () => {
  expect(only('tools/build.ts', 'features/notes/ui/card.ts')).toEqual(
    ['features/notes/ui/card.ts', 'tools/build.ts']
      .flatMap((file) => Array.from({ length: 10 }, (_, index) => `${file} ${index + 1}`))
      .toSorted(),
  );
});

test('react-native passes in a named native host file only', () => {
  expect(only(host, 'apps/app/native/screen.ts')).toEqual([
    'apps/app/native/host.ts 2',
    'apps/app/native/screen.ts 1',
    'apps/app/native/screen.ts 2',
  ]);
});

test('a package whose name only starts like a banned one passes', () => {
  expect(only('packages/design-system/ui/svg.ts')).toEqual([]);
});

test('bannedPackage names the package that a subpath belongs to', () => {
  expect(ReactPolicy.bannedPackage('react/jsx-runtime')).toBe('react');
  expect(ReactPolicy.bannedPackage('@rn-primitives/slot/dist')).toBe('@rn-primitives/slot');
  expect(ReactPolicy.bannedPackage('react-native-svg')).toBeNull();
});
