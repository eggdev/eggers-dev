import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/jobs-screen';
import * as Web from '@features/studio/web/jobs';
import * as JobFilters from '@features/studio/web/jobs-filters';
import type * as Query from '@repo/jobs/types/studio-query';
import { Effect } from 'effect';
import { HtmlScene } from 'effect/ui/html/testing';
import { Locator, Story } from 'effect/ui/testing';

test('only requests a bounded page with search, stage and recommendation applied', () => {
  expect(
    Screen.jobQueryOf({
      stage: 'applied',
      order: 'newest',
      q: '  maps  ',
      pick: 'Apply',
      cursor: 'next',
    }),
  ).toEqual({
    limit: 25,
    cursor: 'next',
    q: 'maps',
    excludeClosed: undefined,
    stage: 'Applied',
    recommendation: 'Apply',
    hasAlerts: undefined,
    sort: 'newest',
    place: undefined,
    workplace: undefined,
    posted: undefined,
    role: undefined,
    skill: undefined,
    payMin: undefined,
    payMax: undefined,
    scoreMin: undefined,
    scoreMax: undefined,
  });
});

test('carries the quality filters into the query', () => {
  const query = Screen.jobQueryOf({
    stage: 'all',
    order: 'fit',
    q: '',
    pick: '',
    place: ' NYC ',
    workplace: 'remote-us',
    posted: '24h',
    role: 'Backend',
    skill: 'TypeScript',
    payMin: 120_000,
    payMax: 180_000,
    scoreMin: 6,
    scoreMax: 9,
  });
  expect(query).toMatchObject({
    place: 'NYC',
    workplace: 'remote-us',
    posted: '24h',
    role: 'Backend',
    skill: 'TypeScript',
    payMin: 120_000,
    payMax: 180_000,
    scoreMin: 6,
    scoreMax: 9,
  });
  expect(
    Screen.jobQueryOf({ stage: 'all', order: 'fit', q: '', pick: '', workplace: 'Anywhere' })
      .workplace,
  ).toBeUndefined();
  expect(
    Screen.jobQueryOf({ stage: 'all', order: 'fit', q: '', pick: '', posted: '30d' }).posted,
  ).toBeUndefined();

  const parsed = Screen.filtersOf({ posted: '3d', pulseVersion: 0 });
  expect(parsed.posted).toBe('3d');
  expect(JobFilters.activeFiltersOf(parsed)).toEqual([
    { id: 'posted', label: 'Posted: Last 3 days', clear: { posted: '' } },
  ]);
  expect(JobFilters.clearAllPatch.posted).toBe('');
});

test('keeps flagged jobs and unknown route values queryable', () => {
  expect(Screen.jobQueryOf({ stage: 'flagged', order: 'invalid', q: '', pick: '' }).hasAlerts).toBe(
    true,
  );
  expect(Screen.jobQueryOf({ stage: 'flagged', order: 'invalid', q: '', pick: '' }).sort).toBe(
    'fit',
  );
  expect(Screen.jobQueryOf({ stage: 'offer', order: 'fit', q: '', pick: '' }).stage).toBe('Offer');
  expect(Screen.isOpenFilter('closed')).toBe(false);
});

function job(id: string): Query.JobSummary {
  return {
    id,
    company: 'Fernwick',
    title: 'Routing Engineer',
    companyId: '',
    place: '',
    url: '',
    source: 'typed',
    foundBy: '',
    stage: 'Applied',
    listed: true,
    readState: 'done',
    readProblem: '',
    pay: '',
    workplace: '',
    department: '',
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
  };
}

test('appends each job once, retries an append in place, and rejects a stale page after refresh', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const props = {
          stage: 'applied',
          order: 'newest',
          q: 'maps',
          pick: 'Apply',
          pulseVersion: 0,
        };
        const { Message, requestOf } = Screen;
        const story = yield* Story.make(Web.JobsScreen, props);
        const { key, query } = requestOf(props, story.model);
        expect(query).toMatchObject({
          stage: 'Applied',
          sort: 'newest',
          q: 'maps',
          recommendation: 'Apply',
        });
        const page = {
          jobs: [job('first')],
          total: 3,
          stageCounts: { Found: 0, Saved: 0, Applied: 3, Interviewing: 0, Offer: 0, Closed: 0 },
          alertCount: 0,
          nextCursor: 'second',
        };
        story.send(Message.Received({ key, cursor: null, page, problem: '' }));
        const load = Message.LoadMore({ key, cursor: 'second' });
        story.send(load).send(load);
        expect(story.model.loadingMore).toBe(true);
        story.send(Message.Received({ key, cursor: 'second', page: null, problem: 'Try again' }));
        expect(story.model.jobs.map(({ id }) => id)).toEqual(['first']);
        expect(story.model.moreProblem).toBe('Try again');
        story.send(load).send(
          Message.Received({
            key,
            cursor: 'second',
            page: {
              ...page,
              jobs: [job('first'), job('second'), job('second')],
              nextCursor: 'third',
            },
            problem: '',
          }),
        );
        expect(story.model.jobs.map(({ id }) => id)).toEqual(['first', 'second']);
        story.send(Message.LoadMore({ key, cursor: 'third' })).send(Message.Retried());
        story.send(
          Message.Received({
            key,
            cursor: 'third',
            page: { ...page, jobs: [job('third')], nextCursor: null },
            problem: '',
          }),
        );
        expect(story.model.jobs.map(({ id }) => id)).toEqual(['first', 'second']);
        story.send(
          Message.Received({
            key: requestOf(props, story.model).key,
            cursor: null,
            page,
            problem: '',
          }),
        );
        expect(story.model.jobs.map(({ id }) => id)).toEqual(['first']);
        expect(story.model.loadingMore).toBe(false);
      }),
    ),
  ));

test('updates stage optimistically, removes Closed rows from All, and bumps revision on Saved', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const props = { stage: 'all', order: 'fit', q: '', pick: '', pulseVersion: 0 };
        const { Message, requestOf } = Screen;
        const story = yield* Story.make(Web.JobsScreen, props);
        const { key } = requestOf(props, story.model);
        story.send(
          Message.Received({
            key,
            cursor: null,
            page: {
              jobs: [
                { ...job('first'), stage: 'Found' },
                { ...job('second'), stage: 'Found' },
              ],
              total: 2,
              stageCounts: { Found: 2, Saved: 0, Applied: 0, Interviewing: 0, Offer: 0, Closed: 0 },
              alertCount: 0,
              nextCursor: null,
            },
            problem: '',
          }),
        );
        const initialRevision = story.model.revision;
        story.send(Message.Staged({ id: 'first', stage: 'Saved' }));
        expect(story.model.pending).toBe(true);
        expect(story.model.saveStatus).toBe('Saving…');
        expect(story.model.jobs.find((row) => row.id === 'first')?.stage).toBe('Saved');
        expect(story.model.total).toBe(2);
        story
          .expectExact(
            Screen.JobsAction.make({
              action: Screen.action.SetStage({ id: 'first', stage: 'Saved' }),
            }),
          )
          .resolve(Screen.JobsAction, '');
        expect(story.model.pending).toBe(false);
        expect(story.model.saveStatus).toBe('Stage saved');
        expect(story.model.revision).toBe(initialRevision + 1);

        story.send(Message.Staged({ id: 'second', stage: 'Closed' }));
        expect(story.model.jobs.map(({ id }) => id)).toEqual(['first']);
        expect(story.model.total).toBe(1);
        expect(story.model.saveStatus).toBe('Saving…');
        story
          .expectExact(
            Screen.JobsAction.make({
              action: Screen.action.SetStage({ id: 'second', stage: 'Closed' }),
            }),
          )
          .resolve(Screen.JobsAction, '');
        expect(story.model.saveStatus).toBe('Stage saved');
        expect(story.model.revision).toBe(initialRevision + 2);
      }),
    ),
  ));

test('jobs list renders quick screen depth, confidence, and check status distinctly from deep ratings', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const props = { stage: 'all', order: 'fit', q: '', pick: '', pulseVersion: 0 };
        const story = yield* Story.make(Web.JobsScreen, props);
        const { key } = Screen.requestOf(props, story.model);
        story.send(
          Screen.Message.Received({
            key,
            cursor: null,
            problem: '',
            page: {
              jobs: [
                {
                  ...job('deep-9'),
                  title: 'Deep Staff Frontend',
                  fit: {
                    state: 'rated',
                    score: 9,
                    grade: 'A',
                    recommendation: 'Apply',
                    depth: 'deep',
                    confidence: 0,
                    stopCount: 0,
                    qualificationCount: 4,
                    missingRequiredCount: 0,
                    ratedAt: '2026-12-27T00:00:00.000Z',
                  },
                },
                {
                  ...job('legacy-quick-9'),
                  title: 'Unverified Quick Role',
                  fit: {
                    state: 'rated',
                    score: 9,
                    grade: '',
                    recommendation: 'Apply',
                    depth: 'quick',
                    confidence: 91,
                    stopCount: 0,
                    qualificationCount: 0,
                    missingRequiredCount: 0,
                    ratedAt: '2026-12-27T00:00:00.000Z',
                  },
                },
                {
                  ...job('capped-quick-5'),
                  title: 'Principal Python Role',
                  fit: {
                    state: 'rated',
                    score: 5,
                    grade: '',
                    recommendation: 'Maybe',
                    depth: 'quick',
                    confidence: 94,
                    stopCount: 0,
                    qualificationCount: 3,
                    missingRequiredCount: 1,
                    ratedAt: '2026-12-27T00:00:00.000Z',
                  },
                },
              ],
              total: 3,
              stageCounts: { Found: 3, Saved: 0, Applied: 0, Interviewing: 0, Offer: 0, Closed: 0 },
              alertCount: 0,
              nextCursor: null,
            },
          }),
        );
        const scene = HtmlScene.start(Web.JobsScreen, props).given(story.model);
        const items = Locator.attr('role', 'listitem')
          .all(scene.root)
          .map((node) => Locator.textOf(node));
        expect(items[0]).toContain('Deep Staff Frontend');
        expect(items[0]).toContain('9/10');
        expect(items[0]).toContain('A');
        expect(items[0]).not.toContain('Quick screen');
        expect(items[1]).toContain('Quick screen 9/10');
        expect(items[1]).toContain('91% confidence');
        expect(items[1]).toContain('Qualifications unchecked');
        expect(items[2]).toContain('Quick screen 5/10');
        expect(items[2]).toContain('94% confidence');
        expect(items[2]).toContain('1 required missing');
      }),
    ),
  ));
