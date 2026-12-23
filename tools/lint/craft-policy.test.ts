import { beforeAll, expect, test } from 'bun:test';
import path from 'node:path';

import * as LintImports from '@tools/testing/lint-imports';

const root = path.resolve(import.meta.dir, '../..');
const rules = [
  'reduced-motion-scroll',
  'no-press-when-disabled',
  'prefer-dvh',
  'prefer-size-shorthand',
  'reveal-on-focus',
  'no-low-level-font-settings',
  'closed-variants',
  'no-reach-in-selectors',
  'no-font-weight-shift',
  'no-template-duplicates',
];

const config = JSON.stringify({
  plugins: [],
  jsPlugins: [{ name: 'repo-craft', specifier: path.resolve(root, 'tools/lint/craft-policy.mjs') }],
  rules: {
    ...Object.fromEntries(rules.map((rule) => [`repo-craft/${rule}`, 'error'])),
    'repo-craft/no-reach-in-selectors': ['error', { allow: ['apps/web/src/account-shell.ts'] }],
  },
});

const reachIn = [
  "export const a = (h) => h.div.class('[&_svg]:size-4');",
  "export const b = (h, Button) => Button(h, { className: '[&>span]:truncate' });",
].join('\n');

const closedVariants = [
  'export type CardOptions = {',
  '  readonly variant?: string;',
  '  readonly size?: string | undefined;',
  '};',
  'export type GoodOptions = {',
  "  readonly variant?: 'plain' | 'raised';",
  "  readonly size?: 'sm' | 'md' | number;",
  '};',
].join('\n');

const weights = [
  'const styles = stylex.create({',
  '  base: { fontWeight: 400 },',
  "  button: { fontWeight: { default: 400, ':hover': 600 } },",
  "  control: { ':active': { fontWeight: 600 } },",
  "  input: { '&:focus-visible': { fontWeight: 600 } },",
  '  selected: { fontWeight: 500 },',
  '  presetOn: { fontWeight: 500 },',
  '  bold: { fontWeight: 700 },',
  '});',
].join('\n');

const duplicates = [
  "import { icon } from './ix-icon';",
  "import { input } from './text-area';",
  "import { popup } from './menu';",
  "import { toast } from 'sonner';",
  "const dropdown = import('./gooey-dropdown');",
  "import { group } from './menu-group';",
].join('\n');

let all: string[] = [];

const only = (...files: ReadonlyArray<string>) => {
  const wanted = new Set(files);
  return all.filter((line) => wanted.has((line.split(' ')[1] ?? '').split(':')[0] ?? ''));
};

beforeAll(async () => {
  const diagnostics = await LintImports.runOxlint(
    {
      'package.json': '{ "workspaces": ["apps/*", "features/*", "packages/*"] }',
      'oxlint.json': config,
      'features/notes/web/scroll-bad.ts': [
        "export const a = (node: HTMLElement) => node.scrollTo({ top: 0, behavior: 'smooth' });",
        "export const b = (h) => h.div.class('scroll-smooth');",
      ].join('\n'),
      'features/notes/web/scroll-ternary.ts': [
        "export const a = (node: HTMLElement) => { const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches; node.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' }); };",
        "export const b = (h) => h.div.class('motion-safe:scroll-smooth');",
      ].join('\n'),
      'features/notes/web/scroll-guard.ts':
        "export const a = (node: HTMLElement) => { if (!matchMedia('(prefers-reduced-motion: reduce)').matches) { node.scrollIntoView({ behavior: 'smooth' }); } };",
      'features/notes/web/press.ts': [
        "export const a = (h) => h.button.class('disabled:opacity-50 active:scale-97');",
        "export const b = (h) => h.button.class('aria-disabled:opacity-50', 'motion-safe:group-active:scale-95');",
        "export const c = (h) => h.button.class('disabled:opacity-50 enabled:active:scale-97');",
        "export const d = (h) => h.button.class('disabled:opacity-50 active:scale-97 disabled:active:scale-100');",
        "export const e = (h, disabled) => h.button.class(disabled ? 'opacity-50' : 'active:scale-97');",
      ].join('\n'),
      'features/notes/web/dvh.ts': [
        "export const a = (h) => h.div.class('min-h-screen md:h-screen');",
        "export const b = (h) => h.div.class('min-h-dvh md:h-dvh');",
      ].join('\n'),
      'features/notes/web/size.ts': [
        "export const a = (h) => h.div.class('w-4 h-4');",
        "export const b = (h) => h.div.class('pointer-coarse:w-11 pointer-coarse:h-11');",
        "export const c = (h) => h.div.class('size-4');",
        "export const d = (h) => h.div.class('w-4 h-6');",
        "export const e = (h, tall) => h.div.class(tall ? 'h-4' : 'w-4');",
      ].join('\n'),
      'features/notes/web/reveal.ts': [
        "export const a = (h) => h.div.class('opacity-0 group-hover:opacity-100');",
        "export const b = (h) => h.div.class('opacity-0 group-hover:opacity-100 group-focus-within:opacity-100');",
        "export const c = (h) => h.div.class('data-starting-style:opacity-0');",
      ].join('\n'),
      'features/notes/web/font.ts': [
        'export const a = { fontFeatureSettings: \'"tnum"\' };',
        "export const b = { fontVariantNumeric: 'tabular-nums' };",
      ].join('\n'),
      'packages/design-system/ui/options/custom.ts': closedVariants,
      'features/notes/model/types.ts': closedVariants,
      'features/notes/web/reach.ts': reachIn,
      'packages/design-system/ui/web/form-row.ts': reachIn,
      'apps/web/src/gallery/demo.ts': reachIn,
      'apps/web/src/account-shell.ts': reachIn,
      'features/notes/web/weight.ts': weights,
      'packages/design-system/ui/styles/weight.ts': weights,
      'packages/design-system/ui/styles/weight.test.ts': weights,
      'apps/web/src/duplicates.ts': duplicates,
      'apps/web/src/duplicates.test.ts': duplicates,
      'packages/design-system/ui/web/duplicates.ts': duplicates,
    },
    { config: 'oxlint.json', cwd: true },
  );
  all = diagnostics
    .filter((item) => item.code.startsWith('repo-craft('))
    .map((item) => `${item.code.slice(11, -1)} ${item.filename}:${item.labels[0]?.span.line}`)
    .toSorted();
});

test('font weight stays stable across pointer, keyboard and selection states', () => {
  const product = 'features/notes/web/weight.ts';
  const design = 'packages/design-system/ui/styles/weight.ts';
  expect(only(product, design, 'packages/design-system/ui/styles/weight.test.ts')).toEqual(
    [product, design].flatMap((file) =>
      [3, 4, 5, 6, 7].map((line) => `no-font-weight-shift ${file}:${line}`),
    ),
  );
});

test('template duplicates are forbidden in product imports and allowed inside the design system', () => {
  const product = 'apps/web/src/duplicates.ts';
  expect(
    only(product, 'apps/web/src/duplicates.test.ts', 'packages/design-system/ui/web/duplicates.ts'),
  ).toEqual([1, 2, 3, 4, 5].map((line) => `no-template-duplicates ${product}:${line}`));
});

test('reduced-motion-scroll flags unguarded smooth scroll and allows matchMedia or motion-safe', () => {
  expect(
    only(
      'features/notes/web/scroll-bad.ts',
      'features/notes/web/scroll-ternary.ts',
      'features/notes/web/scroll-guard.ts',
    ),
  ).toEqual([
    'reduced-motion-scroll features/notes/web/scroll-bad.ts:1',
    'reduced-motion-scroll features/notes/web/scroll-bad.ts:2',
  ]);
});

test('no-press-when-disabled flags unguarded active scale on disableable controls', () => {
  expect(only('features/notes/web/press.ts')).toEqual([
    'no-press-when-disabled features/notes/web/press.ts:1',
    'no-press-when-disabled features/notes/web/press.ts:2',
  ]);
});

test('prefer-dvh flags static viewport height classes and allows dvh', () => {
  expect(only('features/notes/web/dvh.ts')).toEqual([
    'prefer-dvh features/notes/web/dvh.ts:1',
    'prefer-dvh features/notes/web/dvh.ts:1',
  ]);
});

test('prefer-size-shorthand flags matching width and height utilities in the same class string', () => {
  expect(only('features/notes/web/size.ts')).toEqual([
    'prefer-size-shorthand features/notes/web/size.ts:1',
    'prefer-size-shorthand features/notes/web/size.ts:2',
  ]);
});

test('reveal-on-focus requires focus visibility alongside hover reveal', () => {
  expect(only('features/notes/web/reveal.ts')).toEqual([
    'reveal-on-focus features/notes/web/reveal.ts:1',
  ]);
});

test('no-low-level-font-settings flags fontFeatureSettings for features with CSS properties', () => {
  expect(only('features/notes/web/font.ts')).toEqual([
    'no-low-level-font-settings features/notes/web/font.ts:1',
  ]);
});

test('closed-variants flags open string variant/size in design-system options only', () => {
  expect(
    only('packages/design-system/ui/options/custom.ts', 'features/notes/model/types.ts'),
  ).toEqual([
    'closed-variants packages/design-system/ui/options/custom.ts:2',
    'closed-variants packages/design-system/ui/options/custom.ts:3',
  ]);
});

test('no-reach-in-selectors flags product reach-in selectors and skips design-system, gallery and allow list', () => {
  expect(
    only(
      'features/notes/web/reach.ts',
      'packages/design-system/ui/web/form-row.ts',
      'apps/web/src/gallery/demo.ts',
      'apps/web/src/account-shell.ts',
    ),
  ).toEqual([
    'no-reach-in-selectors features/notes/web/reach.ts:1',
    'no-reach-in-selectors features/notes/web/reach.ts:2',
  ]);
});
