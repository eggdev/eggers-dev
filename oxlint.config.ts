import { defineConfig } from 'oxlint';
import antiSlop from 'ultracite/oxlint/anti-slop';
import core from 'ultracite/oxlint/core';

const screens = ['**/apps/{web,*-web,native,*-native}/**/*.{ts,tsx}', '**/features/**/*.{ts,tsx}'];
const client = [...screens, '**/packages/*/ui/**/*.{ts,tsx}'];
const portable = [
  '**/packages/*/contract/**/*.ts',
  '**/packages/*/commands/**/*.ts',
  '**/packages/*/workflows/**/*.ts',
];

const effectHooks = {
  name: 'react',
  message:
    'React is removed from this repository. Use Effect UI components, Commands and Queries, so the model holds every state a test replays.',
};
const networkMessage =
  'Only the sync engine (`packages/sync`) uses the network or device storage. Read records through sync queries or run a command. See docs/principles/local-first.md.';
const networkGlobals = [
  'fetch',
  'WebSocket',
  'XMLHttpRequest',
  'EventSource',
  'indexedDB',
  'localStorage',
  'sessionStorage',
].map((name) => ({ name, message: networkMessage }));
const networkProperties = [
  ...['window', 'globalThis', 'self'].flatMap((object) =>
    [
      'fetch',
      'WebSocket',
      'XMLHttpRequest',
      'EventSource',
      'indexedDB',
      'localStorage',
      'sessionStorage',
    ].map((property) => ({ object, property, message: networkMessage })),
  ),
  { object: 'navigator', property: 'sendBeacon', message: networkMessage },
];

export default defineConfig({
  extends: [core],
  ignorePatterns: [
    ...(core.ignorePatterns ?? []),
    '.agents/**',
    '.claude/**',
    '.codex/**',
    '.cursor/**',
    '.data/**',
  ],
  jsPlugins: [
    ...(antiSlop.jsPlugins ?? []),
    { name: 'repo-imports', specifier: './tools/lint/import-policy.mjs' },
    { name: 'repo-classes', specifier: './tools/lint/class-policy.mjs' },
    { name: 'repo-gates', specifier: './tools/lint/gate-policy.mjs' },
    { name: 'repo-effect', specifier: './tools/lint/effect-policy.mjs' },
    { name: 'repo-tests', specifier: './tools/lint/test-policy.mjs' },
    { name: 'repo-components', specifier: './tools/lint/component-policy.mjs' },
    { name: 'repo-features', specifier: './tools/lint/feature-policy.mjs' },
    { name: 'repo-determinism', specifier: './tools/lint/determinism-policy.mjs' },
    { name: 'repo-layout', specifier: './tools/lint/layout-policy.mjs' },
    { name: 'repo-keyboard', specifier: './tools/lint/keyboard-policy.mjs' },
    { name: 'repo-react', specifier: './tools/lint/react-policy.mjs' },
    { name: 'repo-ui', specifier: './tools/lint/ui-mistakes-policy.mjs' },
    { name: 'repo-a11y', specifier: './tools/lint/a11y-policy.mjs' },
    { name: 'repo-slop', specifier: './tools/lint/slop-policy.mjs' },
    { name: 'repo-craft', specifier: './tools/lint/craft-policy.mjs' },
  ],
  rules: {
    'func-style': ['error', 'declaration', { allowArrowFunctions: true }],
    'typescript/array-type': ['error', { default: 'array', readonly: 'generic' }],
    'no-nested-ternary': 'error',
    'typescript/consistent-type-definitions': ['error', 'type'],
    'import/no-default-export': 'error',
    'sort-keys': 'off',
    'no-await-in-loop': 'off',
    'promise/avoid-new': 'off',
    'default-case': 'off',
    'prefer-named-capture-group': 'off',
    'no-plusplus': 'off',
    'no-bitwise': 'off',
    'no-negated-condition': 'off',
    'no-duplicate-imports': 'off',
    'func-names': ['error', 'always', { generators: 'never' }],
    'no-redeclare': 'off',
    'unicorn/throw-new-error': 'off',
    'unicorn/no-array-method-this-argument': 'off',
    'prefer-destructuring': ['error', { object: true, array: false }],
    'typescript/no-explicit-any': 'error',
    'typescript/no-non-null-assertion': 'error',
    'typescript/ban-ts-comment': [
      'error',
      { 'ts-expect-error': true, 'ts-ignore': true, 'ts-nocheck': true, 'ts-check': true },
    ],
    'anti-slop/no-chained-type-assertions': 'error',
    'anti-slop/no-widen-then-assert': 'error',

    'repo-imports/aliases-only': 'error',
    'repo-imports/tier-direction': 'error',
    'repo-imports/feature-isolation': 'error',
    'repo-imports/section-access': 'error',
    'repo-imports/server-only': 'error',
    'repo-imports/no-cycles': 'error',
    'repo-imports/vendor-owner': 'error',
    'repo-imports/languages': 'error',
    'repo-imports/testing-imports': 'error',
    'repo-imports/no-internal-mocks': 'error',
    'repo-imports/no-reexports': 'error',
    'repo-imports/namespace-imports': 'error',

    'no-restricted-imports': ['error', { paths: [effectHooks] }],
    'repo-determinism/no-ambient-time': 'error',

    'repo-effect/run-at-edges': 'error',
    'repo-effect/pure-component-callbacks': 'error',
    'repo-effect/tagged-errors': 'error',
    'repo-effect/no-react-effects': 'error',
    'repo-effect/no-switch': 'error',
    'repo-effect/use-null-for-stateless-model': 'error',
    'repo-effect/keep-effect-import-names': 'error',
    'repo-effect/evolve-model-fields': 'error',
    'repo-effect/render-optional-children-with-and': 'error',
    'repo-effect/prefer-union-variant-guards': 'error',
    'repo-effect/prefer-effect-array-helpers': 'error',
    'repo-effect/pascal-case-components-only': 'error',

    'repo-classes/no-arbitrary-values': 'error',
    'repo-classes/speed-tokens-only': 'error',
    'repo-classes/no-transition-all': 'error',
    'repo-classes/no-unnamed-transition': 'error',
    'repo-classes/no-dark-variant': 'error',
    'repo-classes/no-small-touch-target': 'error',
    'repo-classes/no-viewport-variant': 'error',
    'repo-classes/known-tokens': 'error',
    'repo-classes/raw-style-values': 'error',
    'repo-classes/product-utilities': 'error',
    'repo-react/no-react': ['error', { reactNative: [] }],
    'repo-keyboard/handler-registry': 'error',
    'repo-a11y/aria-label-needs-role': 'error',
    'repo-a11y/dialog-needs-name': 'error',
    'repo-a11y/no-double-disabled': 'error',
    'repo-a11y/stable-live-region': 'error',
    'repo-a11y/no-hidden-live-region': 'error',
    'repo-a11y/no-hidden-focusable': 'error',
    'repo-a11y/no-number-input-for-codes': 'error',
    'repo-a11y/no-paste-block': 'error',
    'repo-a11y/no-redundant-aria-label': 'error',
    'repo-a11y/label-in-name': 'error',
    'repo-slop/no-silent-catch': 'error',
    'repo-craft/reduced-motion-scroll': 'error',
    'repo-craft/no-press-when-disabled': 'error',
    'repo-craft/prefer-dvh': 'error',
    'repo-craft/prefer-size-shorthand': 'error',
    'repo-craft/reveal-on-focus': 'error',
    'repo-craft/no-low-level-font-settings': 'error',
    'repo-craft/closed-variants': 'error',
    'repo-craft/no-reach-in-selectors': 'error',
    'repo-craft/no-font-weight-shift': 'error',
    'repo-craft/no-template-duplicates': 'error',

    'repo-components/design-system-only': 'error',
    'repo-components/require-button-variant': 'error',
    'repo-components/no-restyle': 'error',
    'repo-components/max-label-chars': 'error',
    'repo-components/max-per-view': 'error',
    'repo-components/no-fixtures': 'error',
    'repo-features/shared-logic': 'error',
    'repo-features/shared-routes': 'error',
  },
  overrides: [
    {
      files: client,
      rules: {
        'no-restricted-imports': ['error', { paths: [effectHooks] }],
        'no-restricted-globals': ['error', ...networkGlobals],
        'no-restricted-properties': ['error', ...networkProperties],
        'repo-layout/no-nested-cards': 'error',
        'repo-layout/no-viewport-reads': ['error', { shell: ['apps/web/src/app.ts'] }],
      },
    },
    {
      files: screens,
      rules: {
        'repo-ui/no-loading-text': 'error',
        'repo-ui/placeholder-label': 'error',
        'repo-ui/icon-button-name': 'error',
        'repo-ui/control-label': 'error',
        'repo-ui/vague-action-label': 'error',
        'repo-ui/no-separator-join': 'error',
        'repo-ui/no-uppercase-text': 'error',
        'repo-ui/no-sparkles-icon': 'error',
        'repo-ui/no-input-sublabel': 'error',
        'repo-ui/no-keyboard-hints-on-native': 'error',
      },
    },
    {
      files: portable,
      rules: {
        'no-restricted-imports': ['error', { paths: [effectHooks] }],
        'no-restricted-globals': ['error', ...networkGlobals],
        'no-restricted-properties': ['error', ...networkProperties],
      },
    },
    {
      files: [
        '**/packages/*/commands/**/*.server.ts',
        '**/packages/*/contract/**/*.server.ts',
        '**/packages/*/workflows/**/*.server.ts',
      ],
      rules: {
        'no-restricted-imports': ['error', { paths: [effectHooks] }],
        'no-restricted-globals': 'error',
        'no-restricted-properties': 'off',
      },
    },
    {
      files: ['**/packages/sync/**/*.{ts,tsx}'],
      rules: {
        'no-restricted-globals': 'error',
        'no-restricted-properties': 'off',
      },
    },
    {
      files: [
        'apps/web/lib/public-page/ask-public-chat.ts',
        'apps/web/lib/public-page/read-public.ts',
      ],
      rules: {
        'no-restricted-globals': 'off',
        'no-restricted-properties': 'off',
      },
    },
    {
      files: [
        '**/apps/*/**/*.{ts,tsx}',
        '**/features/*/**/*.{ts,tsx}',
        '**/packages/*/**/*.{ts,tsx}',
        '**/tools/**/*.{ts,tsx}',
      ],

      rules: { 'typescript/consistent-type-assertions': ['error', { assertionStyle: 'never' }] },
    },
    {
      files: ['**/*.test.{ts,tsx}', '**/*.spec.{ts,tsx}', '**/*.pw.ts', '**/*.journey.ts'],
      rules: {
        'repo-tests/no-hidden-tests': 'error',
        'repo-tests/no-sleep-or-retry': 'error',
        'repo-tests/no-snapshots': 'error',
        'repo-tests/assert-behavior': 'error',
      },
    },
    {
      files: ['**/packages/*/testing/**/*.{ts,tsx}', '**/*.test.{ts,tsx}', '**/*.pw.ts'],
      rules: { 'typescript/consistent-type-assertions': 'off' },
    },
    {
      files: ['**/*.test.{ts,tsx}'],
      rules: {
        'no-restricted-imports': ['error', { paths: [effectHooks] }],
        'no-restricted-globals': 'error',
        'no-restricted-properties': 'off',
      },
    },
    {
      files: [
        '*.config.{ts,mts,js,mjs}',
        'tools/hooks/paths.mjs',
        'tools/lint/import-policy.mjs',
        'tools/lint/class-policy.mjs',
        'tools/lint/gate-policy.mjs',
        'tools/lint/effect-policy.mjs',
        'tools/lint/test-policy.mjs',
        'tools/lint/component-policy.mjs',
        'tools/lint/feature-policy.mjs',
        'tools/lint/determinism-policy.mjs',
        'tools/lint/layout-policy.mjs',
        'tools/lint/keyboard-policy.mjs',
        'tools/lint/react-policy.mjs',
        'tools/lint/ui-mistakes-policy.mjs',
        'tools/lint/a11y-policy.mjs',
        'tools/lint/slop-policy.mjs',
        'tools/lint/craft-policy.mjs',
      ],
      rules: {
        'import/no-default-export': 'off',
        'repo-imports/aliases-only': 'off',
      },
    },
    {
      files: ['apps/*/**/*.{ts,tsx}', 'features/*/**/*.{ts,tsx}', 'packages/*/**/*.{ts,tsx}'],
      rules: {
        'repo-gates/one-gate': [
          'error',
          {
            gates: {},
          },
        ],
      },
    },
    {
      files: ['apps/*/src/worker.ts', 'apps/*/workerd/*/worker.ts'],
      rules: { 'import/no-default-export': 'off', 'max-classes-per-file': 'off' },
    },
  ],
});
