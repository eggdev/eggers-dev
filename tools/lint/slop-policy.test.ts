import { expect, test } from 'bun:test';

import * as LintImports from '@tools/testing/lint-imports';

test('silent catch requires handling or a reason for a constant fallback', async () => {
  const file = 'tools/example.ts';
  const bodies = [
    '',
    'return []',
    'return {}',
    'return null',
    'return false',
    'return 0',
    "return ''",
    '/* optional capability */ return null',
    'return recover()',
    'throw err',
    'log(err);return []',
  ];
  expect(
    await LintImports.lint(
      {
        [file]: bodies
          .map((body, i) => `function f${i}(){try{read()}catch(err){${body}}}`)
          .join('\n'),
      },
      ['repo-slop'],
    ),
  ).toEqual(Array.from({ length: 7 }, () => `${file} repo-slop/no-silent-catch`));
});

test('a failed API call cannot masquerade as an empty list of required checks', async () => {
  expect(
    await LintImports.lint(
      {
        'tools/github/status.ts': [
          'function checks(result){if(!result.ok){return [];}return result.data;}',
          'function safe(result){if(!result.ok){throw new Error(result.err);}return result.data;}',
          'function optional(result){if(!result.ok){/* optional metadata */ return [];}return result.data;}',
          'function guard(result){if(!result.ok){return;}use(result.data);}',
          'function unrelated(result){if(!result.visible){return [];}return result.data;}',
        ].join('\n'),
      },
      ['repo-slop'],
    ),
  ).toEqual(['tools/github/status.ts repo-slop/no-silent-catch']);
});
