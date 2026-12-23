import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/jobs-screen';
import * as Web from '@features/studio/web/jobs';
import type * as Query from '@repo/jobs/types/studio-query';
import { Effect } from 'effect';
import { Story } from 'effect/ui/testing';

test('only requests a bounded page with search, stage and recommendation applied', () => {
  expect(Screen.jobQueryOf('applied', 'newest', '  maps  ', 'Apply', 'next')).toEqual({
    limit: 25,
    cursor: 'next',
    q: 'maps',
    excludeClosed: undefined,
    stage: 'Applied',
    recommendation: 'Apply',
    hasAlerts: undefined,
    sort: 'newest',
  });
});

test('keeps flagged jobs and unknown route values queryable', () => {
  expect(Screen.jobQueryOf('flagged', 'invalid', '', '').hasAlerts).toBe(true);
  expect(Screen.jobQueryOf('flagged', 'invalid', '', '').sort).toBe('fit');
  expect(Screen.jobQueryOf('offer', 'fit', '', '').stage).toBe('Offer');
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
