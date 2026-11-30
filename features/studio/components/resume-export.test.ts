import { expect, test } from 'bun:test';

import { resumeText } from '@features/studio/components/resume-export';
import { emptyProfile } from '@repo/profile/contract/profile';

const facts = new Map([
  ['f-backlog', 'Cut the queue backlog by 40 percent in one quarter.'],
  ['f-guide', 'Wrote the on-call guide that new engineers use.'],
]);
const profile = {
  ...emptyProfile('2026-11-30T00:00:00.000Z'),
  name: 'Ada Example',
  email: 'ada@example.com',
  links: [{ label: 'Site', url: 'https://ada.example' }],
};

test('the export holds the profile header and only the lines the bank still supports', () => {
  const text = resumeText(
    profile,
    [
      { part: 'Action', text: 'Wrote the on-call guide', factIds: ['f-guide'] },
      { part: 'Result', text: 'Cut the queue backlog by 40 percent', factIds: ['f-backlog'] },
      { part: 'Result', text: 'Cut the queue backlog by 90 percent', factIds: ['f-backlog'] },
      { part: 'Learning', text: 'Wrote the on-call guide', factIds: ['f-removed'] },
    ],
    facts,
  );
  expect(text).toBe(
    [
      'Ada Example\nada@example.com\nhttps://ada.example',
      'Action: Wrote the on-call guide',
      'Result: Cut the queue backlog by 40 percent',
    ].join('\n\n'),
  );
});

test('an empty profile adds no blank header', () => {
  expect(
    resumeText(
      undefined,
      [{ part: 'Action', text: 'Wrote the on-call guide', factIds: ['f-guide'] }],
      facts,
    ),
  ).toBe('Action: Wrote the on-call guide');
});
