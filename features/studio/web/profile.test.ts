import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/profile-screen';
import * as Web from '@features/studio/web/profile';
import * as Profile from '@repo/profile/contract/profile';
import { EditProfile } from '@repo/profile/ui/edit-profile';
import { Effect } from 'effect';
import { Story } from 'effect/ui/testing';

test('blurring saves a trimmed profile edit once and waits for sync confirmation', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const { Message } = Screen;
        const story = yield* Story.make(Web.ProfileScreen, { pulseVersion: 0 });
        story
          .loaded('profile', Profile.emptyProfile(''))
          .send(Message.ChangedText({ field: 'name', value: ' Ada Lovelace ' }))
          .send(Message.BlurredText({ field: 'name' }))
          .expectExact(EditProfile.make({ name: 'Ada Lovelace' }))
          .resolve(EditProfile, 'profile-transaction');
        expect(Screen.profileSaveStatus(story.model, true, false)).toBe('Saving…');
        story.send(Message.SaveText({ field: 'name', revision: 1 })).expectNone();
        story.send(
          Message.Synced({
            id: 'profile-transaction',
            source: 'name',
            revision: 1,
            error: '',
          }),
        );
        expect(Screen.profileSaveStatus(story.model, true, false)).toBe('All changes saved');
      }),
    ),
  ));

test('a malformed email remains in the draft without issuing a command', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const story = yield* Story.make(Web.ProfileScreen, { pulseVersion: 0 });
        story
          .loaded('profile', Profile.emptyProfile(''))
          .send(Screen.Message.ChangedText({ field: 'email', value: 'broken-address' }))
          .send(Screen.Message.BlurredText({ field: 'email' }))
          .expectNone();
        expect(story.model.checked).toContain('email');
        expect(story.model.drafts.email?.value).toBe('broken-address');
      }),
    ),
  ));

test('links normalize web addresses, omit blank rows and refuse incomplete rows', () => {
  expect(
    Screen.storedLinks([
      { label: ' My site ', url: ' example.com ' },
      { label: '', url: '' },
    ]),
  ).toEqual([{ label: 'My site', url: 'https://example.com' }]);
  expect(Screen.storedLinks([{ label: 'Incomplete', url: '' }])).toBeNull();
});
