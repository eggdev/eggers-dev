import { expect, test } from 'bun:test';

import * as SelectorDrift from '@tools/journeys/selector-drift';

test('extractRemovedLabels keeps removed human labels and skips CSS, paths, and retained strings', () => {
  const diff = [
    '--- a/features/capture/web/capture.ts',
    '+++ b/features/capture/web/capture.ts',
    "-const submit = 'Save draft';",
    "-const kept = 'Still here';",
    "-const cls = 'flex gap-2 text-sm';",
    "-const route = '/projects/new';",
    "+const submit = 'Save capture';",
  ].join('\n');
  const current = "const kept = 'Still here';\nconst submit = 'Save capture';\n";
  expect(SelectorDrift.extractRemovedLabels(diff, current)).toEqual(['Save draft']);
});

test('findJourneyLabelMatches detects Playwright and Maestro selectors', () => {
  const web = [
    "await page.getByRole('button', { name: 'Save draft' }).click();",
    "await page.getByText('Other label').click();",
  ].join('\n');
  expect(
    SelectorDrift.findJourneyLabelMatches('features/capture/journeys/capture.pw.ts', web, [
      'Save draft',
    ]),
  ).toEqual([{ file: 'features/capture/journeys/capture.pw.ts', line: 1, label: 'Save draft' }]);

  const ios = ['- tapOn: "Save draft"', '- assertVisible: Other'].join('\n');
  expect(
    SelectorDrift.findJourneyLabelMatches(
      'features/capture/journeys/capture-ios.maestro.yaml',
      ios,
      ['Save draft'],
    ),
  ).toEqual([
    {
      file: 'features/capture/journeys/capture-ios.maestro.yaml',
      line: 1,
      label: 'Save draft',
    },
  ]);
});
