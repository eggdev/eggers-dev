import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/resume-workbench-screen';
import * as Web from '@features/studio/web/resume-workbench';
import * as ApplyGuide from '@repo/jobs/contract/apply-guide';
import * as Publication from '@repo/jobs/contract/resume-publication';
import type * as Query from '@repo/jobs/types/studio-query';
import * as Profile from '@repo/profile/contract/profile';
import { Effect } from 'effect';
import { HtmlScene } from 'effect/ui/html/testing';
import { Locator, Story } from 'effect/ui/testing';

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
          .send(Message.ToggledAllPoints())
          .send(Message.ToggledAllKeywords())
          .expectNone();

        expect(story.model.versions).toBe(true);
        expect(story.model.version).toBe(2);
        expect(story.model.showAllPoints).toBe(true);
        expect(story.model.showAllKeywords).toBe(true);
        expect(story.model.refresh).toBe(2);
      }),
    ),
  ));

test('generalResumeStatus uses plain published copy when public lines exist', () => {
  const now = '2026-12-22T00:00:00.000Z';
  const profile = { ...Profile.emptyProfile(now), name: 'Ada Lovelace', headline: 'Engineer' };
  const sources = Publication.publicResumeSourcesOf(
    {
      roles: [
        {
          id: 'role-1',
          employer: 'Acme',
          title: 'Engineer',
          start: '2022-01',
          end: '',
          private: false,
          createdAt: now,
          updatedAt: now,
        },
      ],
      projects: [
        {
          id: 'proj-1',
          roleId: 'role-1',
          name: 'Search',
          context: '',
          action: '',
          result: '',
          learning: '',
          private: false,
          createdAt: now,
          updatedAt: now,
        },
      ],
      facts: [
        {
          id: 'fact-1',
          projectId: 'proj-1',
          text: 'Cut search latency by half.',
          private: false,
          createdAt: now,
          updatedAt: now,
        },
      ],
      technologies: [],
      education: [],
      certifications: [],
    },
    profile,
  );
  const status = Screen.generalResumeStatus(
    {
      id: 'general',
      state: 'ready',
      problem: '',
      lines: [
        {
          part: 'Action',
          text: 'Cut search latency by half.',
          factIds: ['fact-1'],
          checking: false,
        },
      ],
      bankVersion: 'v1',
      updatedAt: now,
    },
    sources,
  );
  expect(status).toBe('Published on your public page');
});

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

test('reserves viewport height and shows a writing skeleton immediately on Write before async ready', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const { ChangeResume, Message, Operation } = Screen;
        const props = {
          resumeId: seededDetail.job.id,
          pulseVersion: 1,
          initialJob: seededDetail,
          modelConnected: true,
        };
        const story = yield* Story.make(Web.ResumeWorkbench, props);
        story.loaded('profile', Profile.emptyProfile(''));

        story.send(Message.Perform({ operation: Operation.Write({ flagged: false }) }));
        expect(story.model.writingPhase).toBe('requesting');
        const writingScene = HtmlScene.start(Web.ResumeWorkbench, props)
          .given(story.model)
          .loaded('profile', Profile.emptyProfile(''));
        expect(Locator.attr('aria-label', 'Writing resume').all(writingScene.root)).toHaveLength(1);
        expect(writingScene.root.attrs?.['class']).toContain('min-h-dvh');

        story
          .expectExact(
            ChangeResume.make({
              id: seededDetail.job.id,
              operation: Operation.Write({ flagged: false }),
              revision: null,
            }),
          )
          .resolve(
            ChangeResume,
            Message.Completed({ id: seededDetail.job.id, index: null, revision: null, error: '' }),
          );
        expect(story.model.writingPhase).toBe('waiting');

        story.send(
          Message.Loaded({
            id: seededDetail.job.id,
            job: seededDetail,
            resume: {
              id: seededDetail.job.id,
              state: 'ready',
              problem: '',
              lines: [],
              bankVersion: 'v1',
              updatedAt: '2026-12-22T00:00:00.000Z',
            },
          }),
        );
        expect(story.model.writingPhase).toBe('idle');
      }),
    ),
  ));
