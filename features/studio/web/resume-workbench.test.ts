import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/resume-workbench-screen';
import * as Web from '@features/studio/web/resume-workbench';
import * as ApplyGuide from '@repo/jobs/contract/apply-guide';
import * as Publication from '@repo/jobs/contract/resume-publication';
import type * as Query from '@repo/jobs/types/studio-query';
import * as Return from '@repo/jobs/ui/resume-return';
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

function publishedExample(now: string) {
  return {
    profile: { ...Profile.emptyProfile(now), name: 'Ada Lovelace', headline: 'Engineer' },
    bank: {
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
  };
}

test('generalResumeStatus uses plain published copy when public lines exist', () => {
  const now = '2026-12-22T00:00:00.000Z';
  const { bank, profile } = publishedExample(now);
  const sources = Publication.publicResumeSourcesOf(bank, profile);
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
          heading: 'Tailored resume',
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
        expect(Locator.text(props.heading).all(writingScene.root)).toHaveLength(1);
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

const inlineResume = {
  id: 'general',
  state: 'ready',
  problem: '',
  lines: [
    { part: 'Action', text: 'Built the search index.', factIds: ['fact-1'], checking: false },
  ],
  bankVersion: 'v1',
  updatedAt: '2026-12-22T00:00:00.000Z',
} as const;

test('typing stays local, a late rewrite cannot overwrite it and a refused save leaves an editable draft', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const { Message, Operation, ChangeResume, RewriteLine } = Screen;
        const { id, updatedAt } = inlineResume;
        const story = yield* Story.make(Web.ResumeWorkbench, { resumeId: id, pulseVersion: 1 });
        story.loaded('profile', Profile.emptyProfile(''));
        const proposed = { index: 0, text: 'Built the new search index.', factIds: ['fact-1'] };
        const operation = Operation.EditLine({ ...proposed, expectedUpdatedAt: updatedAt });
        story
          .send(Message.Loaded({ id, resume: inlineResume, job: null }))
          .send(Message.Opened({ index: 0 }))
          .send(Message.Rewrite())
          .expectExact(RewriteLine.make({ id, index: 0, updatedAt, revision: 1 }))
          .keepPending(RewriteLine)
          .send(Message.Edited({ text: proposed.text }))
          .resolve(
            RewriteLine,
            Message.Rewritten({ text: 'Late suggestion', revision: 1, error: '' }),
          )
          .expectNone();
        expect(story.model.draft?.text).toBe(proposed.text);
        expect(story.model.read?.resume?.lines).toEqual(inlineResume.lines);
        story
          .send(Message.Perform({ operation }))
          .expectExact(ChangeResume.make({ id, operation, revision: 2 }))
          .resolve(ChangeResume, Message.Completed({ id, index: 0, revision: 2, error: '' }))
          .send(Message.Loaded({ id, resume: inlineResume, job: null }))
          .send(
            Message.Loaded({
              id,
              resume: {
                ...inlineResume,
                updatedAt: '2026-12-22T00:00:01.000Z',
                lineEdit: proposed,
              },
              job: null,
            }),
          );
        expect(story.model.draft?.submitted).toBe(true);
        const refusedAt = '2026-12-22T00:00:02.000Z';
        story.send(
          Message.Loaded({
            id,
            resume: {
              ...inlineResume,
              updatedAt: refusedAt,
              lineEdit: { ...proposed, reason: 'Check the wording.' },
            },
            job: null,
          }),
        );
        expect(story.model.draft).toMatchObject({
          text: proposed.text,
          submitted: false,
          updatedAt: refusedAt,
        });
        expect(story.model.read?.resume?.lines).toEqual(inlineResume.lines);
        story.send(Message.Perform({ operation })).expectNone();
        expect(story.model.actionError).toContain('changed');
        const retry = Operation.EditLine({ ...proposed, expectedUpdatedAt: refusedAt });
        story
          .send(Message.Perform({ operation: retry }))
          .expectExact(ChangeResume.make({ id, operation: retry, revision: 2 }))
          .resolve(ChangeResume, Message.Completed({ id, index: 0, revision: 2, error: '' }))
          .send(
            Message.Loaded({
              id,
              job: null,
              resume: {
                ...inlineResume,
                updatedAt: '2026-12-22T00:00:03.000Z',
                lines: [{ ...inlineResume.lines[0], text: proposed.text }],
              },
            }),
          );
        expect(story.model.draft).toBeNull();
        expect(story.model.read?.resume?.lines[0]?.text).toBe(proposed.text);
      }),
    ),
  ));

test('connection loss and a failed sync preserve the open draft', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const { Message, Operation, ChangeResume } = Screen;
        const { id, updatedAt } = inlineResume;
        const story = yield* Story.make(Web.ResumeWorkbench, { resumeId: id, pulseVersion: 1 });
        story.loaded('profile', Profile.emptyProfile(''));
        const text = 'Built a search index.';
        const operation = Operation.EditLine({ index: 0, expectedUpdatedAt: updatedAt, text });
        story
          .send(Message.Loaded({ id, resume: inlineResume, job: null }))
          .send(Message.Opened({ index: 0 }))
          .send(Message.Edited({ text }))
          .send(Message.Online({ value: false }))
          .send(Message.Perform({ operation }))
          .expectNone()
          .send(Message.Online({ value: true }))
          .send(Message.Perform({ operation }))
          .expectExact(ChangeResume.make({ id, operation, revision: 2 }))
          .resolve(
            ChangeResume,
            Message.Completed({ id, index: 0, revision: 2, error: 'Could not sync.' }),
          );
        expect(story.model.draft).toMatchObject({ text, submitted: false });
        expect(story.model.actionError).toBe('Could not sync.');
        story
          .send(Message.FailedRead({ id, error: 'Lost connection.' }))
          .send(Message.Perform({ operation }))
          .expectNone();
      }),
    ),
  ));

test('a draft keeps a way out when the bank hides its line or another tab removes it', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const { Message } = Screen;
        const { id, updatedAt } = inlineResume;
        const props = { resumeId: id, pulseVersion: 1 };
        const { bank, profile } = publishedExample(updatedAt);
        const original = 'Cut search latency by half.';
        const resume = { ...inlineResume, lines: [{ ...inlineResume.lines[0], text: original }] };
        const text = 'My unsaved revision';
        const story = yield* Story.make(Web.ResumeWorkbench, props);
        const view = () =>
          HtmlScene.start(Web.ResumeWorkbench, props).given(story.model).loaded('profile', profile);
        story
          .loaded('profile', profile)
          .send(Message.Loaded({ id, resume, job: null }))
          .send(Message.BankChanged({ bank }))
          .send(Message.Opened({ index: 0 }))
          .send(Message.Edited({ text }));
        expect(Locator.text('Save bullet').all(view().root)).toHaveLength(1);
        const hidden = { ...bank, facts: bank.facts.map((f) => ({ ...f, private: true })) };
        story.send(Message.BankChanged({ bank: hidden }));
        const checkRecovery = () => {
          const scene = view().expectMount(Return.navigation({ id, draft: story.model.draft }));
          expect(Locator.text(text).all(scene.root)).toHaveLength(1);
          expect(Locator.text(original).all(scene.root)).toHaveLength(0);
          expect(Locator.text('Save bullet').all(scene.root)).toHaveLength(0);
          scene.click('Close editor').click('Keep my draft');
          expect(Locator.text(text).all(scene.root)).toHaveLength(1);
          scene.click('Close editor').click('Discard draft');
          expect(Locator.text(text).all(scene.root)).toHaveLength(0);
          return scene;
        };
        const recovered = checkRecovery()
          .click('Exports & versions')
          .click('Write entire resume again');
        expect(Locator.text('Confirm rewrite').all(recovered.root)).toHaveLength(1);
        const draft = {
          index: 0,
          original,
          text,
          factIds: ['fact-1'],
          updatedAt,
          submitted: false,
        };
        story.send(Message.Closed()).send(Message.Restored({ draft }));
        checkRecovery();
        story.send(Message.BankChanged({ bank }));
        expect(Locator.text('Save bullet').all(view().root)).toHaveLength(1);
        const empty = { ...resume, lines: [], updatedAt: '2026-12-23T00:00:00.000Z' };
        story.send(Message.Loaded({ id, resume: empty, job: null }));
        expect(Locator.text('Write resume again').all(checkRecovery().root)).toHaveLength(1);
        story.send(Message.Closed()).send(Message.Restored({ draft }));
        checkRecovery();
        const replacement = 'Maintained the search index.';
        const replaced = {
          ...empty,
          lines: [{ ...inlineResume.lines[0], text: replacement }],
        };
        const changedBank = {
          ...bank,
          facts: bank.facts.map((f) => ({ ...f, text: replacement })),
        };
        story
          .send(Message.Loaded({ id, resume: replaced, job: null }))
          .send(Message.BankChanged({ bank: changedBank }));
        expect(Locator.text(replacement).all(checkRecovery().root)).toHaveLength(1);
        const omitted = {
          ...bank,
          roles: bank.roles.map((role) => ({ ...role, resumeRole: 'omit' as const })),
        };
        story
          .send(Message.Closed())
          .send(Message.Loaded({ id, resume, job: null }))
          .send(Message.BankChanged({ bank: omitted }))
          .send(Message.Restored({ draft: { ...draft, text: original } }));
        const unchanged = view().expectMount(Return.navigation({ id, draft: story.model.draft }));
        expect(Locator.text(original).all(unchanged.root)).toHaveLength(0);
        unchanged
          .click('Close editor')
          .click('Exports & versions')
          .click('Write entire resume again');
        expect(Locator.text('Confirm rewrite').all(unchanged.root)).toHaveLength(1);
      }),
    ),
  ));
