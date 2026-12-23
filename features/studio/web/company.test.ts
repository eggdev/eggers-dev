import { expect, test } from 'bun:test';

import * as Browse from '@features/studio/model/companies-expand';
import * as Openings from '@features/studio/model/company-openings-table.model';
import * as Screen from '@features/studio/model/company-screen';
import { CompanyScreen } from '@features/studio/web/company';
import { Effect } from 'effect';
import { Story } from 'effect/ui/testing';

test('separates company detail reads by company, pulse, and revision', () => {
  expect(Screen.companyKey('company-a', 1, 0)).not.toBe(Screen.companyKey('company-a', 0, 0));
  expect(Screen.companyKey('company-a', 1, 0)).not.toBe(Screen.companyKey('company-b', 1, 0));
  expect(Screen.companyKey('company-a', 1, 0)).not.toBe(Screen.companyKey('company-a', 1, 1));
});

test('a refresh invalidates one board read without changing the openings filters', () => {
  expect(Screen.boardReadKey('company-a', 'https://jobs.ashbyhq.com/fernwick', 2)).not.toBe(
    Screen.boardReadKey('company-a', 'https://jobs.ashbyhq.com/fernwick', 1),
  );
});

test('reads the company filters from the URL and grows the visible results by 25', () =>
  Effect.gen(function* () {
    const props = {
      companyId: 'fernwick',
      pulseVersion: 0,
      keyword: 'platform',
      department: 'Engineering',
      workplace: 'Remote',
      order: 'oldest',
      listed: 'week',
    };
    const story = yield* Story.make(CompanyScreen, props);
    const filters = Screen.openingFiltersOf(props);
    expect(Openings.activeOpeningFilters(filters)).toBe(5);
    story.send(Screen.Message.LoadMoreOpenings()).send(Screen.Message.LoadMoreOpenings());
    expect(story.model.visibleOpenings).toBe(75);
    expect(story.model.visibilityKey).toBe(Screen.visibilityKey(props.companyId, filters));
    story
      .send(Screen.Message.Reset())
      .expectExact(Browse.ReplaceCompanySearch.make({ href: '/studio/companies/fernwick' }))
      .resolve(Browse.ReplaceCompanySearch, 'navigated');
    expect(story.model.visibleOpenings).toBe(25);
  }).pipe(Effect.scoped, Effect.runSync));
