import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/companies-screen';
import * as CompaniesView from '@features/studio/web/companies';

test('sends keywords and place through indexed FTS with selected workplace and paging', () => {
  expect(
    Screen.openingsQueryOf({
      keywords: '  engineer ',
      place: ' Oslo ',
      workplace: 'Remote',
      posted: '7d',
      openingSort: 'pay:desc',
      openingPage: 2,
      hasPay: true,
      softwareOnly: false,
    }),
  ).toEqual({
    q: 'engineer Oslo',
    workplace: 'Remote',
    posted: '7d',
    sort: 'pay',
    dir: 'desc',
    page: 2,
    pageSize: 25,
    hasPay: true,
    softwareOnly: false,
  });
});

test('announces the cursor page range and labels single results', () => {
  expect(CompaniesView.resultRange(1267, 25, 25, 'company', 'companies')).toBe(
    '26–50 of 1,267 companies',
  );
  expect(CompaniesView.resultRange(1, 0, 1, 'company', 'companies')).toBe('1 company');
  expect(CompaniesView.resultRange(0, 0, 0, 'company', 'companies')).toBe('0 companies');
});

test('separates identical posting IDs on different boards', () => {
  expect(Screen.openingKey({ boardId: 'ashby:maps', id: '123' })).not.toBe(
    Screen.openingKey({ boardId: 'ashby:rail', id: '123' }),
  );
});
