import { expect, test } from 'bun:test';

import * as Browse from '@features/studio/model/companies-expand';
import * as Openings from '@features/studio/model/company-openings-table.model';
import * as Screen from '@features/studio/model/company-screen';
import { CompanyScreen } from '@features/studio/web/company';
import { preventDoubleSelection } from '@repo/design-system/ui/web/internal/label-selection';
import type * as Query from '@repo/jobs/types/studio-query';
import { Effect } from 'effect';
import { HtmlScene } from 'effect/ui/html/testing';
import { Locator, Story } from 'effect/ui/testing';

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

test('shows the skeleton before a Workday board loads and reveals its openings when ready', () => {
  const boardUrl = 'https://fernwick.wd5.myworkdayjobs.com/External';
  const openingUrl = `${boardUrl}/job/Remote/Staff-Systems-Engineer_R101`;
  const props = { companyId: 'fernwick', pulseVersion: 0 };
  const detail: typeof Query.companyDetail.Type = {
    company: {
      id: 'fernwick',
      name: 'Fernwick',
      domain: 'fernwick.example',
      careers: '',
      board: { provider: 'Workday', url: 'https://fernwick.wd5.myworkdayjobs.com/en-US/External' },
      watched: false,
      watch: null,
      metadata: null,
      summary: null,
      jobCount: 1,
      fitCount: 0,
      bestFit: null,
    },
    companyApplyGuide: null,
    jobs: [
      {
        id: 'job-1',
        company: 'Fernwick',
        companyId: 'fernwick',
        title: 'Platform Engineer',
        place: 'Remote',
        url: `${boardUrl}/job/Remote/Platform-Engineer_R100`,
        source: 'pull',
        foundBy: '',
        stage: 'Saved',
        listed: true,
        readState: 'done',
        readProblem: '',
        pay: '',
        workplace: 'Remote',
        department: 'Engineering',
        foundAt: '',
        updatedAt: '',
        postedAt: '',
        closesAt: '',
        appliedAt: '',
        appliedVia: '',
        followUpAt: '',
        promptAlertCount: 0,
        contactCount: 0,
        fit: null,
      },
    ],
    total: 1,
    nextCursor: null,
    contacts: [],
  };
  const key = Screen.companyKey('fernwick', 0, 0);
  const boardKey = Screen.boardReadKey('fernwick', boardUrl, 0);
  const pendingModel = {
    owner: 'fernwick',
    key,
    detail,
    problem: '',
    jobsLoad: null,
    revision: 0,
    boardRevision: 0,
    boardKey: '',
    live: null,
    boardFailed: false,
    visibilityKey: '',
    visibleOpenings: Openings.openingsPageSize,
    pending: false,
    statusTarget: '',
    status: '',
    now: 0,
  };
  const pendingScene = HtmlScene.start(CompanyScreen, props).given(pendingModel);
  expect(Locator.attr('aria-label', 'Company openings').all(pendingScene.root)).toHaveLength(0);
  expect(Locator.text('Search openings').all(pendingScene.root)).toHaveLength(0);
  expect(Locator.text('Organization').all(pendingScene.root)).toHaveLength(1);
  expect(Locator.text('How to apply').all(pendingScene.root)).toHaveLength(0);
  expect(Locator.attr('aria-label', 'Tracked jobs').all(pendingScene.root)).toHaveLength(0);
  expect(Locator.attr('aria-hidden', 'true').all(pendingScene.root).length).toBeGreaterThan(0);
  expect(
    Locator.attr('aria-label', 'Current openings').all(pendingScene.root)[0]?.attrs?.['class'],
  ).toBe('flex min-h-96 flex-col gap-3');

  const loadedModel = {
    ...pendingModel,
    boardKey,
    live: {
      checkedAt: '2026-12-23T00:00:00.000Z',
      openings: [
        {
          id: '/job/Remote/Staff-Systems-Engineer_R101',
          title: 'Staff Systems Engineer',
          place: 'Remote',
          department: 'Systems',
          workplace: 'Remote',
          postedAt: '2026-12-20T00:00:00.000Z',
          url: openingUrl,
        },
      ],
    },
  };
  const loadedScene = HtmlScene.start(CompanyScreen, props).given(loadedModel);
  for (const model of [
    loadedModel,
    { ...loadedModel, boardRevision: 1 },
    { ...loadedModel, live: { ...loadedModel.live, openings: [] } },
    { ...pendingModel, boardKey, boardFailed: true },
    {
      ...pendingModel,
      detail: {
        ...detail,
        company: { ...detail.company, board: null, careers: 'https://fernwick.example/jobs' },
      },
    },
  ]) {
    const { root } = HtmlScene.start(CompanyScreen, props).given(model);
    expect(Locator.text('How to apply').all(root)).toHaveLength(1);
    expect(Locator.attr('aria-label', 'Tracked jobs').all(root)).toHaveLength(1);
  }
  expect(Locator.attr('aria-label', 'Company openings').all(loadedScene.root)).toHaveLength(1);
  expect(Locator.text('Staff Systems Engineer').all(loadedScene.root)).toHaveLength(1);
  for (const field of ['Search openings', 'Department', 'Workplace', 'Sort openings', 'Listed']) {
    loadedScene.expectMount(
      Locator.and(Locator.tag('label'), Locator.text(field)),
      preventDoubleSelection(),
    );
  }
  loadedScene
    .click(Locator.attr('aria-label', 'Add to Jobs, Staff Systems Engineer'))
    .expectExact(
      Screen.SaveCompany.make({
        action: Screen.action.Track({
          boardUrl,
          openingId: '/job/Remote/Staff-Systems-Engineer_R101',
          company: 'Fernwick',
          title: 'Staff Systems Engineer',
          place: 'Remote',
          url: openingUrl,
          matchByName: true,
        }),
      }),
    )
    .resolve(Screen.SaveCompany, '');
  expect(
    Locator.attr('aria-label', 'Current openings').all(loadedScene.root)[0]?.attrs?.['class'],
  ).toBe('flex min-h-96 flex-col gap-3');
});
