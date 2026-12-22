import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/company-screen';

test('separates company detail cursor scopes', () => {
  expect(Screen.companyKey('company-a', ['first'])).not.toBe(Screen.companyKey('company-a', []));
  expect(Screen.companyKey('company-a', ['first'])).not.toBe(
    Screen.companyKey('company-b', ['first']),
  );
});

test('a refresh invalidates one board read without changing the openings filters', () => {
  expect(Screen.boardReadKey('company-a', 'https://jobs.ashbyhq.com/fernwick', 2)).not.toBe(
    Screen.boardReadKey('company-a', 'https://jobs.ashbyhq.com/fernwick', 1),
  );
});
