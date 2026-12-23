import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/applications-screen';
import * as Web from '@features/studio/web/applications';
import { Effect } from 'effect';
import { Story } from 'effect/ui/testing';

test('only marks an open application with a due date at or before now', () => {
  const followUpAt = '2027-01-18T12:00:00.000Z';
  const now = Date.parse(followUpAt);
  expect(Screen.isFollowUpDue({ stage: 'Interviewing', followUpAt }, now)).toBe(true);
  expect(Screen.isFollowUpDue({ stage: 'Applied', followUpAt }, now - 1)).toBe(false);
  expect(Screen.isFollowUpDue({ stage: 'Closed', followUpAt }, now)).toBe(false);
  expect(Screen.isFollowUpDue({ stage: 'Applied', followUpAt: '' }, now)).toBe(false);
});

test('uses the route status and ignores a cursor from a previous status or pulse', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const props = { status: 'interviewing', pulseVersion: 2 };
        const { Message, filterOf, keyOf } = Screen;
        const story = yield* Story.make(Web.ApplicationsScreen, props);
        expect(filterOf(props.status)).toBe('interviewing');
        expect(filterOf('unknown')).toBe('active');
        const key = keyOf(props, story.model);
        const page = {
          applications: [],
          counts: { active: 2, applied: 0, interviewing: 2, offer: 0, archived: 0, all: 2 },
          total: 2,
          nextCursor: 'next',
        };
        story.send(Message.Received({ key, cursor: null, page, problem: '' }));
        story.send(
          Message.LoadMore({
            key: keyOf({ ...props, status: 'active' }, story.model),
            cursor: 'next',
          }),
        );
        story.send(
          Message.LoadMore({
            key: keyOf({ ...props, pulseVersion: 1 }, story.model),
            cursor: 'next',
          }),
        );
        expect(story.model.loadingMore).toBe(false);
        story.send(Message.LoadMore({ key, cursor: 'next' }));
        expect(story.model.loadingMore).toBe(true);
        story.send(
          Message.Received({
            key,
            cursor: 'next',
            page: { ...page, nextCursor: null },
            problem: '',
          }),
        );
        expect(story.model.nextCursor).toBeNull();
        expect(story.model.loadingMore).toBe(false);
      }),
    ),
  ));
