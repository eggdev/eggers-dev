import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/general-resume-screen';
import * as Web from '@features/studio/web/general-resume';
import { Effect } from 'effect';
import { Story } from 'effect/ui/testing';

test('a readiness refresh retains the last bank counts and allows a retry', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const { Message } = Screen;
        const story = yield* Story.make(Web.GeneralResumeScreen, { pulseVersion: 0 });
        const bank = {
          roles: 1,
          projects: 2,
          facts: 3,
          technologies: 4,
          education: 0,
          certifications: 1,
        };
        story
          .send(Message.ReadinessChanged({ bank }))
          .send(Message.ReadinessFailed({ error: 'Temporary error' }));
        expect(story.model.bank).toEqual(bank);
        story.send(Message.RetryReadiness());
        expect(story.model.retry).toBe(1);
        expect(story.model.error).toBe('');
      }),
    ),
  ));
