import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/job-screen';
import * as Web from '@features/studio/web/job';
import { Effect } from 'effect';
import { Story } from 'effect/ui/testing';

test('keeps dates anchored to their selected calendar day', () => {
  expect(Screen.applicationDate('2028-02-29')).toBe('2028-02-29T00:00:00.000Z');
  expect(Screen.applicationDate('2026-02-29')).toBeNull();
  expect(Screen.applicationDate('2027-12-03T04:00:00Z')).toBeNull();
  expect(Screen.applicationDate('')).toBe('');
});

test('shows only the latest section save status on the job detail page', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const story = yield* Story.make(Web.JobScreen, { jobId: 'job-1', pulseVersion: 0 });
        const stageAction = Screen.actions.Stage({ id: 'job-1', stage: 'Applied' });
        story.send(Screen.Message.Action({ action: stageAction }));
        expect(story.model.status.job).toBe('Saving…');
        story.expectExact(Screen.SaveJob.make({ action: stageAction })).resolve(Screen.SaveJob, '');
        expect(story.model.status.job).toBe('All changes saved');
        expect(story.model.status.application).toBe('');

        const methodAction = Screen.actions.ApplicationMethod({
          id: 'job-1',
          appliedVia: 'referral',
        });
        story.send(Screen.Message.Action({ action: methodAction }));
        expect(story.model.status.job).toBe('');
        expect(story.model.status.application).toBe('Saving…');
        story
          .expectExact(Screen.SaveJob.make({ action: methodAction }))
          .resolve(Screen.SaveJob, '');
        expect(story.model.status.job).toBe('');
        expect(story.model.status.application).toBe('All changes saved');
      }),
    ),
  ));
