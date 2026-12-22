import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/resume-workbench-screen';
import * as Web from '@features/studio/web/resume-workbench';
import * as ApplyGuide from '@repo/jobs/contract/apply-guide';
import type * as Query from '@repo/jobs/types/studio-query';
import * as Profile from '@repo/profile/contract/profile';
import { Effect } from 'effect';
import { Story } from 'effect/ui/testing';

const seededDetail: typeof Query.jobDetail.Type = {
  job: {
    id: 'job-1',
    company: 'Fernwick',
    title: 'Routing Engineer',
    place: 'Paris',
    posting: 'On-site in Paris.',
    url: '',
    source: 'typed',
    postingKey: '',
    companyId: '',
    stage: 'Found',
    listed: true,
    readState: 'done',
    readProblem: '',
    foundAt: '2026-12-22T00:00:00.000Z',
    updatedAt: '2026-12-22T00:00:00.000Z',
  },
  fit: null,
  resume: null,
  interviewPrep: null,
  contacts: [],
  companyContacts: [],
  companyApplyGuide: null,
  applyGuide: {
    companyKey: 'fernwick',
    channel: ApplyGuide.applyChannels[0],
    email: '',
    subjectHint: '',
    externalUrl: '',
    artifacts: [],
    snippet: '',
    sourceUrl: '',
    source: 'none',
    overridesAts: false,
    lastCheckedAt: '',
    lastProblem: '',
  },
};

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

test('seeds read state and model connection immediately from initialJob props', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const story = yield* Story.make(Web.ResumeWorkbench, {
          resumeId: seededDetail.job.id,
          pulseVersion: 1,
          initialJob: seededDetail,
          modelConnected: false,
        });
        story.loaded('profile', Profile.emptyProfile(''));
        expect(story.model.read?.id).toBe(seededDetail.job.id);
        expect(story.model.read?.job?.job.title).toBe('Routing Engineer');
        expect(story.model.connected).toBe(false);
      }),
    ),
  ));
