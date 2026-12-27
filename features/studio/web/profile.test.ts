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
        expect(Screen.profileSaveStatus(story.model, true, false)).toBe('');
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

test('general resume status stays empty until resumeLoaded resolves', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const { Message } = Screen;
        const profile = Profile.emptyProfile('');
        const story = yield* Story.make(Web.ProfileScreen, { pulseVersion: 0 });
        story.loaded('profile', profile).send(
          Message.BankChanged({
            bank: {
              roles: [],
              projects: [],
              facts: [],
              technologies: [],
              education: [],
              certifications: [],
            },
          }),
        );
        expect(story.model.resumeLoaded).toBe(false);
        expect(Screen.summaryStatuses(story.model, profile).generalResume).toBe('');

        story.send(Message.GeneralResumeFailed());
        expect(Screen.summaryStatuses(story.model, profile).generalResume).toBe(
          'Could not read the general resume.',
        );

        story.send(Message.GeneralResumeChanged({ resume: null }));
        expect(story.model.resumeLoaded).toBe(true);
        expect(Screen.summaryStatuses(story.model, profile).generalResume).toBe('Not written yet');
      }),
    ),
  ));

test('a malformed email or incomplete link suppresses All changes saved', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const story = yield* Story.make(Web.ProfileScreen, { pulseVersion: 0 });
        story
          .loaded('profile', Profile.emptyProfile(''))
          .send(Screen.Message.ChangedText({ field: 'name', value: 'Ada Lovelace' }))
          .send(Screen.Message.BlurredText({ field: 'name' }))
          .expectExact(EditProfile.make({ name: 'Ada Lovelace' }))
          .resolve(EditProfile, 'tx-1')
          .send(Screen.Message.Synced({ id: 'tx-1', source: 'name', revision: 1, error: '' }));
        expect(Screen.profileSaveStatus(story.model, true, false)).toBe('All changes saved');
        story
          .send(Screen.Message.ChangedText({ field: 'email', value: 'broken-address' }))
          .send(Screen.Message.BlurredText({ field: 'email' }))
          .expectNone();
        expect(story.model.checked).toContain('email');
        expect(story.model.drafts.email?.value).toBe('broken-address');
        expect(Screen.profileSaveStatus(story.model, true, false)).toBe('');
      }),
    ),
  ));

test('removing a link while an incomplete link remains suppresses All changes saved', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const story = yield* Story.make(Web.ProfileScreen, { pulseVersion: 0 });
        story
          .loaded('profile', Profile.emptyProfile(''))
          .send(Screen.Message.ChangedText({ field: 'name', value: 'Ada Lovelace' }))
          .send(Screen.Message.BlurredText({ field: 'name' }))
          .expectExact(EditProfile.make({ name: 'Ada Lovelace' }))
          .resolve(EditProfile, 'tx-name')
          .send(Screen.Message.Synced({ id: 'tx-name', source: 'name', revision: 1, error: '' }));
        expect(Screen.profileSaveStatus(story.model, true, false)).toBe('All changes saved');

        story
          .send(Screen.Message.AddedLink())
          .send(Screen.Message.ChangedLink({ id: 'new-2', part: 'label', value: 'Site' }))
          .send(Screen.Message.ChangedLink({ id: 'new-2', part: 'url', value: 'https://a.test' }))
          .send(Screen.Message.AddedLink())
          .send(Screen.Message.ChangedLink({ id: 'new-5', part: 'label', value: 'Incomplete' }))
          .send(Screen.Message.RemovedLink({ id: 'new-2' }));
        expect(story.model.linkDraft?.dirty).toBe(false);
        expect(Screen.profileSaveStatus(story.model, true, false)).toBe('');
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
