import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/linkedin-screen';
import * as Web from '@features/studio/web/linkedin';
import * as Profile from '@repo/profile/contract/profile';
import { Effect } from 'effect';
import { Story } from 'effect/ui/testing';

test('a write refusal surfaces separately from editing status', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const { ChangeLinkedIn, Message } = Screen;
        const story = yield* Story.make(Web.LinkedInScreen, { pulseVersion: 0 });
        story
          .loaded('profile', Profile.emptyProfile(''))
          .send(Message.Write())
          .expectExact(ChangeLinkedIn.make({ intent: 'write' }))
          .resolve(
            ChangeLinkedIn,
            Message.WriteFinished({ error: 'Your knowledge bank holds no facts yet.' }),
          );
        expect(story.model.writeError).toBe('Your knowledge bank holds no facts yet.');
        expect(story.model.edited).toBe(false);
      }),
    ),
  ));
