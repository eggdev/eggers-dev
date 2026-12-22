import { expect, test } from 'bun:test';

import * as Shared from '@features/studio/model/bank-screen';
import * as Screen from '@features/studio/model/project-screen';
import { ProjectScreen } from '@features/studio/web/project';
import { Effect, Schema } from 'effect';
import { Story } from 'effect/ui/testing';

test('the project editor accepts every CARL part and scope field', () => {
  const isField = Schema.is(Screen.projectField);
  for (const field of [
    'context',
    'action',
    'result',
    'learning',
    'teamSize',
    'partners',
    'reach',
  ]) {
    expect(isField(field)).toBe(true);
  }
  expect(isField('private')).toBe(false);
  expect(ProjectScreen.props.make({ projectId: 'project', pulseVersion: 0 }).projectId).toBe(
    'project',
  );
});

test('project and fact privacy dispatch the same server-waiting command with the correct record', () => {
  Effect.gen(function* () {
    const story = yield* Story.make(ProjectScreen, { projectId: 'project', pulseVersion: 0 });
    story
      .send(Screen.Message.ChangedPrivacy({ record: 'fact', id: 'fact', value: true }))
      .expectExact(Shared.BankPrivacy.make({ record: 'fact', id: 'fact', private: true }))
      .resolve(Shared.BankPrivacy, null)
      .send(Screen.Message.ChangedPrivacy({ record: 'project', id: 'project', value: true }))
      .expectExact(Shared.BankPrivacy.make({ record: 'project', id: 'project', private: true }))
      .resolve(Shared.BankPrivacy, 'Try again');
    expect(story.model.edited).toBe(true);
    expect(story.model.error).toBe('Try again');
  }).pipe(Effect.scoped, Effect.runSync);
});
