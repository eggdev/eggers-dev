import { expect, test } from 'bun:test';

import { MarkVisitorOwnerAction } from '@features/studio/model/visitors-owner-action';
import * as Screen from '@features/studio/model/visitors-screen';
import * as Web from '@features/studio/web/visitors';
import { Effect } from 'effect';
import { Story } from 'effect/ui/testing';

test('formats latency, relative timestamps, filters, and verdict pills', () => {
  expect(Screen.filterOf('unanswered')).toBe('unanswered');
  expect(Screen.filterOf('fit-checks')).toBe('fit-checks');
  expect(Screen.filterOf('owner')).toBe('owner');
  expect(Screen.filterOf('unknown')).toBe('all');
  expect(Screen.filterOf()).toBe('all');

  expect(Screen.formatLatency(0)).toBe('0ms');
  expect(Screen.formatLatency(450)).toBe('450ms');
  expect(Screen.formatLatency(1800)).toBe('1.8s');

  const now = Date.parse('2026-12-29T12:00:00.000Z');
  expect(Screen.formatAskedAt(now - 20_000, now)).toBe('Just now');
  expect(Screen.formatAskedAt(now - 5 * 60_000, now)).toBe('5m ago');
  expect(Screen.formatAskedAt(now - 3 * 3_600_000, now)).toBe('3h ago');
  expect(Screen.formatAskedAt(now - 2 * 86_400_000, now)).toBe('2d ago');
  expect(Screen.formatAskedAt(now - 10 * 86_400_000, now)).toBe('2026-12-19 12:00');

  expect(Screen.turnPillOf({ status: 'failed', known: false, fitVerdict: '' })).toEqual({
    label: 'Failed',
    variant: 'destructive-light',
  });
  expect(Screen.turnPillOf({ status: 'answered', known: false, fitVerdict: '' })).toEqual({
    label: 'Unanswered',
    variant: 'warning-light',
  });
  expect(Screen.turnPillOf({ status: 'answered', known: true, fitVerdict: 'strong' })).toEqual({
    label: 'Strong fit',
    variant: 'success-light',
  });
  expect(Screen.turnPillOf({ status: 'answered', known: true, fitVerdict: 'partial' })).toEqual({
    label: 'Partial fit',
    variant: 'info',
  });
  expect(Screen.turnPillOf({ status: 'answered', known: true, fitVerdict: 'not-a-fit' })).toEqual({
    label: 'Not a fit',
    variant: 'outline',
  });
  expect(Screen.turnPillOf({ status: 'answered', known: true, fitVerdict: '' })).toBeNull();
});

test('ignores stale responses, updates summary and turns, toggles owner state, and dispatches filter changes', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const props = { filter: 'unanswered', pulseVersion: 0 };
        const { Message, VisitorsAction, keyOf } = Screen;
        const story = yield* Story.make(Web.VisitorsScreen, props);
        const key = keyOf(props, story.model);
        const data = {
          summary: {
            total: 3,
            last7Days: 2,
            unanswered: 1,
            fitChecks: 1,
            uniqueVisitors: 2,
            ownerTests: 4,
          },
          turns: [
            {
              id: 'turn-1',
              visitor: 'a1b2c3d4e5f6',
              visitorLabel: 'a1b2c3',
              askedAt: Date.parse('2026-12-29T11:30:00.000Z'),
              turnIndex: 0,
              question: 'Are you open to consulting?',
              answer: 'I have not shared that.',
              known: false,
              fitVerdict: '' as const,
              latencyMs: 1800,
              status: 'answered' as const,
              isOwner: false,
              location: 'San Francisco, CA, US',
              org: 'Nous Research',
              source: 'nous',
            },
          ],
        };

        // A stale response for another filter is ignored.
        story.send(
          Message.Received({
            key: keyOf({ filter: 'all', pulseVersion: 0 }, story.model),
            data,
            problem: '',
          }),
        );
        expect(story.model.turns).toHaveLength(0);
        expect(story.model.summary).toBeNull();

        // Matching key updates turns and summary.
        story.send(Message.Received({ key, data, problem: '' }));
        expect(story.model.summary?.unanswered).toBe(1);
        expect(story.model.summary?.ownerTests).toBe(4);
        expect(story.model.turns).toHaveLength(1);

        // Toggling a visitor as owner runs the command and bumps revision on success.
        story
          .send(Message.OwnerToggled({ visitor: 'a1b2c3d4e5f6', isOwner: true }))
          .expectExact(MarkVisitorOwnerAction.make({ visitor: 'a1b2c3d4e5f6', isOwner: true }))
          .resolve(MarkVisitorOwnerAction, true);
        expect(story.model.updatingVisitor).toBe('');
        expect(story.model.revision).toBe(1);

        // Failed owner toggle surfaces an error without bumping revision.
        story
          .send(Message.OwnerToggled({ visitor: 'a1b2c3d4e5f6', isOwner: false }))
          .expectExact(MarkVisitorOwnerAction.make({ visitor: 'a1b2c3d4e5f6', isOwner: false }))
          .resolve(MarkVisitorOwnerAction, false);
        expect(story.model.updatingVisitor).toBe('');
        expect(story.model.revision).toBe(1);
        expect(story.model.problem).toContain('Could not update visitor classification');

        // Selecting a filter runs the router navigation command.
        story
          .send(Message.Filtered({ filter: 'owner' }))
          .expectExact(VisitorsAction.make({ filter: 'owner' }))
          .resolve(VisitorsAction, '');

        // Retrying bumps revision so the subscription re-fetches.
        story.send(Message.Retried());
        expect(story.model.revision).toBe(2);
      }),
    ),
  ));
