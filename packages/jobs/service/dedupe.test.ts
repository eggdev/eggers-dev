import { expect, test } from 'bun:test';

import { isBoardKey } from '@repo/jobs/contract/boards';
import { jobIndexOf, nameKeyOf } from '@repo/jobs/service/dedupe';

test('a name key ignores case, punctuation, accents and company endings, and reads Sr. as senior', () => {
  expect(nameKeyOf('Quillfeather, Inc.', 'Sr. Front-end Engineer')).toBe(
    nameKeyOf('quillfeather', 'Senior front end engineer'),
  );
  expect(nameKeyOf('Fjördly GmbH', 'Engineer')).toBe('fjordly|engineer');
  expect(nameKeyOf('', 'Engineer')).toBe('');
  expect(isBoardKey('greenhouse:acme:1')).toBe(true);
  expect(isBoardKey('hn:42')).toBe(false);
});

test('a posting shows once: by its board key, or by company and title against a job with no board key', () => {
  const index = jobIndexOf([
    {
      company: 'Quillfeather',
      title: 'Senior Frontend Engineer',
      postingKey: 'ashby:quillfeather:1',
    },
    { company: 'Ottermile', title: 'Staff Engineer', postingKey: 'hn:42' },
    { company: 'Typed Co', title: 'Designer', postingKey: '' },
  ]);
  // The same board posting, from any source.
  expect(
    index.holds({ company: 'Other name', title: 'Other', postingKey: 'ashby:quillfeather:1' }),
  ).toBe(true);
  // A board posting that Hacker News found first, or the owner typed.
  expect(
    index.holds({ company: 'Ottermile', title: 'Staff Engineer', postingKey: 'lever:ottermile:9' }),
  ).toBe(true);
  expect(
    index.holds({ company: 'Typed Co.', title: 'designer', postingKey: 'greenhouse:typed:3' }),
  ).toBe(true);
  // A Hacker News or X job that a board holds by name.
  expect(
    index.holds({ company: 'quillfeather', title: 'Senior Frontend Engineer', postingKey: 'x:7' }),
  ).toBe(true);
  // Two postings of one board with one title, such as two cities, both show.
  expect(
    index.holds({
      company: 'Quillfeather',
      title: 'Senior Frontend Engineer',
      postingKey: 'ashby:quillfeather:2',
    }),
  ).toBe(false);
  index.add({ company: 'Mossgate', title: 'Engineer', postingKey: 'hn:43' });
  expect(index.holds({ company: 'Mossgate', title: 'Engineer', postingKey: 'x:8' })).toBe(true);
});
