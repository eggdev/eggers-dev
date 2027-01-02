import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/job-screen';
import * as Web from '@features/studio/web/job';
import * as ApplyGuide from '@repo/jobs/contract/apply-guide';
import type * as Query from '@repo/jobs/types/studio-query';
import { Effect } from 'effect';
import { HtmlScene } from 'effect/ui/html/testing';
import { Locator, Story } from 'effect/ui/testing';

const nowIso = '2026-12-22T00:00:00.000Z';

function detailWith(company: string, title: string): typeof Query.jobDetail.Type {
  return {
    job: {
      id: 'job-1',
      company,
      title,
      place: 'Remote',
      posting: 'Build distributed systems.',
      url: 'https://acme.example/jobs/1',
      source: 'typed',
      postingKey: '',
      companyId: '',
      stage: 'Found',
      listed: true,
      readState: 'done',
      readProblem: '',
      foundAt: nowIso,
      updatedAt: nowIso,
    },
    fit: null,
    resume: null,
    interviewPrep: null,
    contacts: [],
    companyContacts: [],
    companyApplyGuide: null,
    applyGuide: {
      companyKey: company.toLowerCase(),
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
}

test('keeps dates anchored to their selected calendar day', () => {
  expect(Screen.applicationDate('2028-02-29')).toBe('2028-02-29T00:00:00.000Z');
  expect(Screen.applicationDate('2026-02-29')).toBeNull();
  expect(Screen.applicationDate('2027-12-03T04:00:00Z')).toBeNull();
  expect(Screen.applicationDate('')).toBe('');
});

test('shows only the latest section save status on the job detail page', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const story = yield* Story.make(Web.JobScreen, { jobId: 'job-1', pulseVersion: 0 });
        const stageAction = Screen.actions.Stage({ id: 'job-1', stage: 'Applied' });
        story.send(Screen.Message.Action({ action: stageAction }));
        expect(story.model.status.job).toBe('Saving…');
        story.expectExact(Screen.SaveJob.make({ action: stageAction })).resolve(Screen.SaveJob, '');
        expect(story.model.status.job).toBe('All changes saved');
        expect(story.model.status.application).toBe('');

        const methodAction = Screen.actions.ApplicationMethod({
          id: 'job-1',
          appliedVia: 'referral',
        });
        story.send(Screen.Message.Action({ action: methodAction }));
        expect(story.model.status.job).toBe('');
        expect(story.model.status.application).toBe('Saving…');
        story
          .expectExact(Screen.SaveJob.make({ action: methodAction }))
          .resolve(Screen.SaveJob, '');
        expect(story.model.status.job).toBe('');
        expect(story.model.status.application).toBe('All changes saved');
      }),
    ),
  ));

test('a failed posting read leaves the save confirmation visible and explains manual entry', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const props = { jobId: 'job-1', pulseVersion: 0 };
        const story = yield* Story.make(Web.JobScreen, props);
        const data = detailWith('Harbor Systems', 'Staff Platform Engineer');
        story.send(
          Screen.Message.Received({
            id: props.jobId,
            problem: '',
            data: {
              ...data,
              job: {
                ...data.job,
                source: 'link',
                readState: 'failed',
                readProblem: 'gone',
                posting: '',
              },
            },
          }),
        );
        const scene = HtmlScene.start(Web.JobScreen, props).given({
          ...story.model,
          status: { ...story.model.status, job: 'All changes saved' },
        });
        expect(Locator.textOf(scene.get(Locator.attr('role', 'alert')))).toBe(
          'The job board link no longer exists.',
        );
        expect(Locator.text('All changes saved').all(scene.root)).toHaveLength(1);
        expect(
          Locator.text('Enter the job title and posting text below.').all(scene.root),
        ).toHaveLength(1);
      }),
    ),
  ));

test('renders warm-path search links in Contacts when company is set and hides them when blank', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const props = { jobId: 'job-1', pulseVersion: 0 };
        const story = yield* Story.make(Web.JobScreen, props);
        story.send(
          Screen.Message.Received({
            id: props.jobId,
            problem: '',
            data: detailWith('Harbor Systems', 'Staff Platform Engineer'),
          }),
        );
        const scene = HtmlScene.start(Web.JobScreen, props).given(story.model);
        const list = scene.get(Locator.attr('aria-label', 'Warm-path search links'));
        expect(Locator.textOf(list)).toContain('Find hiring manager');
        expect(Locator.textOf(list)).toContain('Find team engineers');
        expect(Locator.textOf(list)).toContain('Find recruiters');
        const externalLinks = Locator.attr('target', '_blank').all(list);
        expect(externalLinks).toHaveLength(3);
        expect(externalLinks.map((node) => node.attrs?.['rel'])).toEqual([
          'noopener noreferrer',
          'noopener noreferrer',
          'noopener noreferrer',
        ]);
        expect(externalLinks.map((node) => node.attrs?.['href'])).toEqual([
          expect.stringContaining('site%3Alinkedin.com%2Fin'),
          expect.stringContaining('site%3Alinkedin.com%2Fin'),
          expect.stringContaining('site%3Alinkedin.com%2Fin'),
        ]);
        expect(Locator.text('Ask for a warm intro before applying').all(scene.root)).toHaveLength(
          1,
        );

        story.send(
          Screen.Message.Received({
            id: props.jobId,
            problem: '',
            data: detailWith('   ', 'Staff Platform Engineer'),
          }),
        );
        const emptyScene = HtmlScene.start(Web.JobScreen, props).given(story.model);
        expect(
          Locator.attr('aria-label', 'Warm-path search links').all(emptyScene.root),
        ).toHaveLength(0);
      }),
    ),
  ));
