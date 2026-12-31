import { expect, test } from 'bun:test';

import * as Screen from '@features/studio/model/job-screen';
import { JobScreen } from '@features/studio/web/job';
import * as Panels from '@features/studio/web/job-panels';
import type { Update } from '@repo/application/ui/update';
import * as ApplyGuide from '@repo/jobs/contract/apply-guide';
import * as Interview from '@repo/jobs/contract/interview-prep';
import * as Grounding from '@repo/jobs/contract/interview-prep-grounding';
import type * as Query from '@repo/jobs/types/studio-query';
import { Effect, Schema } from 'effect';
import { Component } from 'effect/ui';
import { Html, HtmlServer } from 'effect/ui/html';
import { HtmlScene } from 'effect/ui/html/testing';
import { Locator, Story } from 'effect/ui/testing';

const nowIso = '2026-12-22T00:00:00.000Z';
const nowMs = Date.parse(nowIso);

const bank = {
  roles: [
    {
      id: 'role-1',
      employer: 'Acme',
      title: 'Staff Engineer',
      start: '2022-01',
      end: '',
      private: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ],
  projects: [
    {
      id: 'proj-1',
      roleId: 'role-1',
      name: 'Search',
      context: 'Slow queries',
      action: 'Added FTS5',
      result: 'Cut latency by 90%',
      learning: '',
      private: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ],
  facts: [
    {
      id: 'fact-1',
      projectId: 'proj-1',
      text: 'Reduced search p99 latency by 90% using SQLite FTS5.',
      private: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ],
  technologies: [
    {
      id: 'proj-1:sqlite',
      projectId: 'proj-1',
      key: 'sqlite',
      name: 'SQLite',
      status: 'confirmed' as const,
      source: 'owner' as const,
      evidence: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ],
};

function makeDetail(
  state: 'writing' | 'failed',
  updatedAt: string,
  problem: '' | 'unreadable' = '',
): typeof Query.jobDetail.Type {
  const groundBank = Grounding.prepGroundBankOf(bank);
  const basis = Grounding.evidenceBasisOf(['fact-1'], groundBank);
  return {
    job: {
      id: 'job-1',
      company: 'Beta',
      title: 'Principal Engineer',
      place: 'Remote',
      posting: 'Build fast search systems.',
      url: 'https://beta.example/jobs/1',
      source: 'typed',
      postingKey: '',
      companyId: '',
      stage: 'Interviewing',
      listed: true,
      readState: 'done',
      readProblem: '',
      foundAt: nowIso,
      updatedAt: nowIso,
    },
    fit: null,
    resume: null,
    interviewPrep: {
      id: 'job-1',
      state,
      problem,
      roleProblems: [
        {
          problem: 'Build fast search systems.',
          evidence: 'Build fast search systems.',
        },
        {
          problem: 'Reduce payment latency by 50%',
          evidence: 'Reduce payment latency by 50%',
        },
      ],
      questions: [
        {
          question: 'How did you speed up search?',
          answer: 'Reduced search p99 latency by 90% using SQLite FTS5.',
          factIds: ['fact-1'],
          basis,
          gap: '',
        },
        {
          question: 'How did you migrate deleted system?',
          answer: 'Should be suppressed because fact is missing.',
          factIds: ['deleted-fact'],
          basis: 'old',
          gap: '',
        },
      ],
      hiringManagerNote: '',
      hiringManagerFactIds: [],
      bankVersion: '1',
      updatedAt,
    },
    contacts: [],
    companyContacts: [],
    companyApplyGuide: null,
    applyGuide: {
      companyKey: 'beta',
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

const fixtureDef = Component.define({
  name: 'PrepPanelFixture',
  model: Schema.Null,
  message: Screen.Message,
});

const keep = (state: Update<typeof fixtureDef>) => state;

const noopUpdate = {
  Received: keep,
  WatchRead: keep,
  BankRead: keep,
  TechRead: keep,
  ConnectionRead: keep,
  ClockRead: keep,
  Retried: keep,
  Action: keep,
  Saved: keep,
  CopyNoteRequested: keep,
  NoteCopied: keep,
  EditContact: keep,
  ContactTyped: keep,
  ContactKind: keep,
  ContactCanceled: keep,
  ConfirmDelete: keep,
};

function renderPrep(detail: typeof Query.jobDetail.Type, connected: boolean | null, now: number) {
  const Fixture = Html.component({
    name: 'PrepPanelFixture',
    model: Schema.Null,
    message: Screen.Message,
  }).make({
    init: () => null,
    update: noopUpdate,
    view: (h) => Panels.prepPanel(h, detail, bank, connected, now, '', false),
  });
  return Effect.runPromise(HtmlServer.renderToHtml(Fixture, {}));
}

test('prepPanel preserves grounded prior prep during writing, failed, and stalled runs and gates disconnected generation', async () => {
  const writing = await renderPrep(makeDetail('writing', nowIso), true, nowMs);
  expect(writing.html).toContain('The previous notes stay below until ready.');
  expect(writing.html).toContain('Build fast search systems.');
  expect(writing.html).not.toContain('Reduce payment latency by 50%');
  expect(writing.html).toContain(
    'Posting changed. Regenerate interview prep to refresh role problems.',
  );
  expect(writing.html).toContain('Reduced search p99 latency by 90% using SQLite FTS5.');
  expect(writing.html).toContain('Cited bank evidence was removed.');
  expect(writing.html).not.toContain('Should be suppressed because fact is missing.');

  const failed = await renderPrep(makeDetail('failed', nowIso, 'unreadable'), true, nowMs);
  expect(failed.html).toContain('role="alert"');
  expect(failed.html).toContain('Build fast search systems.');
  expect(failed.html).not.toContain('Reduce payment latency by 50%');
  expect(failed.html).toContain('Reduced search p99 latency by 90% using SQLite FTS5.');

  const stalled = await renderPrep(
    makeDetail(
      'writing',
      new Date(nowMs - Interview.interviewPrepLimits.stoppedAfterMs).toISOString(),
    ),
    true,
    nowMs,
  );
  expect(stalled.html).toContain('role="alert"');
  expect(stalled.html).toContain('stalled after 5 minutes');
  expect(stalled.html).toContain('Build fast search systems.');
  expect(stalled.html).not.toContain('Reduce payment latency by 50%');
  expect(stalled.html).toContain('Reduced search p99 latency by 90% using SQLite FTS5.');

  const disconnected = await renderPrep(makeDetail('failed', nowIso), false, nowMs);
  expect(disconnected.html).toContain('which is not connected.');
  expect(disconnected.html).not.toContain('<button');
});

test('puts extra interview questions behind a collapsed Show more control', async () => {
  const data = makeDetail('writing', nowIso);
  const prep = data.interviewPrep;
  if (prep === null) {
    throw new Error('Expected interview prep fixture');
  }
  const detail = {
    ...data,
    interviewPrep: {
      ...prep,
      questions: globalThis.Array.from({ length: 9 }, (_, index) => ({
        question: `Practice prompt ${index + 1}`,
        answer: '',
        factIds: [],
        basis: '',
        gap: '',
      })),
    },
  };
  const { html } = await renderPrep(detail, true, nowMs);
  expect(html).toContain('Practice prompt 1');
  expect(html).toContain('aria-expanded="false"');
  expect(html).toContain('Show more interview questions');
});

test('shows Slop Sans alongside the copy action for a grounded hiring manager note', async () => {
  const detail = makeDetail('writing', nowIso);
  const prep = detail.interviewPrep;
  if (!prep) {
    throw new Error('Expected interview prep fixture');
  }
  const factIds = ['fact-1'];
  const basis = Grounding.evidenceBasisOf(factIds, Grounding.prepGroundBankOf(bank));
  const { html } = await renderPrep(
    {
      ...detail,
      interviewPrep: {
        ...prep,
        state: 'ready',
        hiringManagerNote: bank.facts[0]?.text ?? '',
        hiringManagerFactIds: factIds,
        bankVersion: Grounding.withHiringManagerBasis(prep.bankVersion, basis),
      },
    },
    true,
    nowMs,
  );
  expect(html).toContain('role="switch"');
  expect(html).toContain('Slop Sans');
  expect(html).toContain('Copy note');
});

test('renders Questions to ask with outward-copy markup and hides the subsection on older prep rows', async () => {
  const detail = makeDetail('writing', nowIso);
  const prep = detail.interviewPrep;
  if (!prep) {
    throw new Error('Expected interview prep fixture');
  }
  const older = await renderPrep(detail, true, nowMs);
  expect(older.html).not.toContain('Questions to ask');

  const withAsks = await renderPrep(
    {
      ...detail,
      interviewPrep: {
        ...prep,
        state: 'ready',
        roleProblems: [],
        questions: [],
        hiringManagerNote: '',
        questionsToAsk: [
          {
            question: 'Have you calibrated directly with the hiring manager on must-haves?',
            why: 'Verifies whether the screen reflects the real bar.',
          },
        ],
      },
    },
    true,
    nowMs,
  );
  expect(withAsks.html).toContain('Questions to ask');
  expect(withAsks.html).toContain('data-outward-copy="true"');
  expect(withAsks.html).toContain(
    'Have you calibrated directly with the hiring manager on must-haves?',
  );
  expect(withAsks.html).toContain('Verifies whether the screen reflects the real bar.');
});

test('a job contact email link preserves the address separator and escapes the local part', () =>
  Effect.runSync(
    Effect.scoped(
      Effect.gen(function* () {
        const props = { jobId: 'job-1', pulseVersion: 0 };
        const detail = makeDetail('writing', nowIso);
        const story = yield* Story.make(JobScreen, props);
        story.send(
          Screen.Message.Received({
            id: props.jobId,
            problem: '',
            data: {
              ...detail,
              contacts: [
                {
                  id: 'contact-1',
                  jobId: props.jobId,
                  name: 'Ada',
                  email: 'ada+work@example.com',
                  kind: 'recruiter',
                  profileUrl: '',
                  notes: '',
                  lastContactedAt: '',
                  createdAt: nowIso,
                  updatedAt: nowIso,
                },
              ],
            },
          }),
        );
        const scene = HtmlScene.start(JobScreen, props).given(story.model);
        const link = scene.get(Locator.attr('href', 'mailto:ada%2Bwork@example.com'));
        expect(Locator.textOf(link)).toBe('ada+work@example.com');
      }),
    ),
  ));

function renderFit(detail: typeof Query.jobDetail.Type) {
  const Fixture = Html.component({
    name: 'FitPanelFixture',
    model: Schema.Null,
    message: Screen.Message,
  }).make({
    init: () => null,
    update: noopUpdate,
    view: (h) => Panels.fitPanel(h, detail, bank, true, false),
  });
  return Effect.runPromise(HtmlServer.renderToHtml(Fixture, {}));
}

test('fitPanel distinguishes unverified quick screens, capped preliminary screens, and deep ratings', async () => {
  const base = makeDetail('writing', nowIso);
  const baseFit = {
    id: 'job-1',
    state: 'rated' as const,
    problem: '' as const,
    summary: '',
    strengths: [],
    gaps: [],
    technologies: [],
    stops: [],
    grade: '' as const,
    qualifications: [],
    duties: [],
    skills: [],
    level: '' as const,
    gapTypes: [],
    roleProblem: '',
    hiringContext: '',
    bankVersion: '1',
    requestedAt: nowIso,
    ratedAt: nowIso,
  };

  const legacyQuick = await renderFit({
    ...base,
    fit: {
      ...baseFit,
      score: 9,
      recommendation: 'Apply',
      depth: 'quick',
      confidence: 91,
      summary: 'Quick screen (91% confidence): aligns with software engineering.',
    },
  });
  expect(legacyQuick.html).toContain('Quick screen 9/10');
  expect(legacyQuick.html).toContain('91% confidence');
  expect(legacyQuick.html).toContain('Qualifications, strengths, and grade are not verified yet.');

  const prelimQuick = await renderFit({
    ...base,
    fit: {
      ...baseFit,
      score: 5,
      recommendation: 'Maybe',
      depth: 'quick',
      confidence: 94,
      level: 'match',
      qualifications: [
        { kind: 'required', text: 'Production Datadog monitoring', status: 'missing', factIds: [] },
      ],
      skills: [
        { name: 'Python', status: 'unclear', factIds: [], projectIds: ['proj-1'] },
        { name: 'Datadog', status: 'missing', factIds: [], projectIds: [] },
      ],
    },
  });
  expect(prelimQuick.html).toContain('Quick screen 5/10');
  expect(prelimQuick.html).toContain('94% confidence');
  expect(prelimQuick.html).toContain('1 required missing');
  expect(prelimQuick.html).toContain('Python');
  expect(prelimQuick.html).toContain('skill, unclear');
  expect(prelimQuick.html).toContain('Datadog');
  expect(prelimQuick.html).toContain('skill, missing');

  const deepFit = await renderFit({
    ...base,
    fit: {
      ...baseFit,
      score: 9,
      recommendation: 'Apply',
      grade: 'A',
      depth: 'deep',
      confidence: 0,
      level: 'match',
      qualifications: [
        { kind: 'required', text: 'SQLite FTS5', status: 'found', factIds: ['fact-1'] },
      ],
      strengths: [{ text: 'Reduced search latency by 90%.', factIds: ['fact-1'] }],
    },
  });
  expect(deepFit.html).toContain('>9/10<');
  expect(deepFit.html).toContain('Grade A');
  expect(deepFit.html).toContain('Deep analysis checked');
  expect(deepFit.html).not.toContain('Quick screen');
  expect(deepFit.html).toContain('min-h-160');

  const ratingFit = await renderFit({
    ...base,
    fit: {
      ...baseFit,
      state: 'rating',
      score: 0,
      recommendation: '',
      depth: 'deep',
      confidence: 0,
    },
  });
  expect(ratingFit.html).toContain('min-h-160');
  expect(ratingFit.html).toContain('aria-label="Rating job"');
  expect(ratingFit.html).toContain('Rating this job…');
});
