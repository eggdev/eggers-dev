import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/resume-workbench-screen';
import * as Web from '@features/studio/web/resume-workbench';
import * as Profile from '@repo/profile/contract/profile';
import { Effect } from 'effect';
import { Story } from 'effect/ui/testing';

test('the flagged write, snapshot save and saved version inspection have distinct actions', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const { ChangeResume, Message, Operation } = Screen;
        const story = yield* Story.make(Web.ResumeWorkbench, {
          resumeId: 'role-1',
          pulseVersion: 2,
        });
        story.loaded('profile', Profile.emptyProfile(''));
        const write = Operation.Write({ flagged: true });
        const save = Operation.SaveVersion();
        const complete = Message.Completed({
          id: 'role-1',
          index: null,
          revision: null,
          error: '',
        });

        story
          .send(Message.Perform({ operation: write }))
          .expectExact(ChangeResume.make({ id: 'role-1', operation: write, revision: null }))
          .resolve(ChangeResume, complete)
          .send(Message.Perform({ operation: save }))
          .expectExact(ChangeResume.make({ id: 'role-1', operation: save, revision: null }))
          .resolve(ChangeResume, complete)
          .send(Message.ToggledVersions())
          .send(Message.ToggledVersion({ version: 2 }))
          .expectNone();

        expect(story.model.versions).toBe(true);
        expect(story.model.version).toBe(2);
        expect(story.model.refresh).toBe(2);
      }),
    ),
  ));
