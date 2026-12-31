import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { markPrivateServer } from '@repo/bank/commands/mark-private.server';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import { writeResumeServer } from '@repo/jobs/commands/write-resume.server';
import * as Resume from '@repo/jobs/contract/resume';
import * as ResumeGrounding from '@repo/jobs/contract/resume-grounding';
import * as PullBoards from '@repo/jobs/jobs/pull-boards';
import * as RateJob from '@repo/jobs/jobs/rate-job';
import { readPosting } from '@repo/jobs/jobs/read-posting';
import * as WriteResume from '@repo/jobs/jobs/write-resume';
import * as WriteResumeCommit from '@repo/jobs/jobs/write-resume-commit';
import * as Resumes from '@repo/jobs/repo/resumes';
import * as ResumeHuman from '@repo/jobs/service/resume-human';
import * as Discovery from '@repo/jobs/testing/discovery';
import * as Jobs from '@repo/jobs/testing/jobs';
import * as Decision from '@repo/model/testing/decision';
import * as Model from '@repo/model/testing/model';
import { editProfileServer } from '@repo/profile/commands/edit-profile.server';
import * as JobRunner from '@repo/sync/runtime/job-runner.server';
import * as SyncDb from '@repo/sync/service/database';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Effect } from 'effect';

const { act, nextAt, org } = Discovery;

const jobList = [
  PullBoards.pullBoards,
  readPosting,
  RateJob.rateJobs,
  RateJob.rateNewJobs,
  RateJob.checkModel,
  WriteResume.writeResumes,
];
const runJobs = JobRunner.runDueJobs<JobServicesOf<typeof jobList>>(jobList);

const seedBankAndProfile = Effect.gen(function* () {
  yield* act(editProfileServer, {
    name: 'Robin Vale',
    headline: 'Platform Engineer building queue systems',
    pitch: 'I ship queue services and runbooks.',
    voice: 'Plainspoken and concrete: name what broke, what shipped, and the exact number.',
    at: nextAt(),
  });
  yield* act(addRoleServer, {
    id: 'r1',
    employer: 'Quillfeather Systems',
    title: 'Platform Engineer',
    start: '2021-01',
    at: nextAt(),
  });
  yield* act(addProjectServer, { id: 'p1', roleId: 'r1', name: 'Payments queue', at: nextAt() });
  yield* act(addFactServer, {
    id: 'f-backlog',
    projectId: 'p1',
    text: 'Cut the queue backlog by 40 percent in one quarter.',
    at: nextAt(),
  });
  yield* act(addFactServer, {
    id: 'f-guide',
    projectId: 'p1',
    text: 'Wrote the on-call guide that new engineers use.',
    at: nextAt(),
  });
  yield* act(addFactServer, {
    id: 'f-private',
    projectId: 'p1',
    text: 'Led private incident reviews for 8 staff.',
    at: nextAt(),
  });
  yield* act(markPrivateServer, { record: 'fact', id: 'f-private', private: true, at: nextAt() });
});

const rating = {
  json: {
    score: 8,
    recommendation: 'Apply',
    summary: 'Queue work fits.',
    strengths: [{ text: 'Cut queue backlogs in production', facts: ['F1'] }],
    gaps: [],
  },
};

const humanPangram = {
  json: {
    headline: 'Fully Human Written',
    fraction_human: 1,
    fraction_ai_assisted: 0,
    fraction_ai: 0,
    num_ai_segments: 0,
    num_ai_assisted_segments: 0,
    windows: [{ text: 'Cut queue backlog 40% in one quarter', label: 'Human' }],
  },
};

const supported = { json: { checks: [{ line: 1, verdict: 'supported', phrase: '' }] } };
const noSummary = { json: { summary: [] } };
const generalSlots = {
  json: {
    slots: [
      {
        slotId: 'S1',
        part: 'Result',
        text: 'Cut the queue backlog by 40 percent in one quarter.',
      },
      { slotId: 'S2', part: 'Action', text: 'Wrote the on-call guide that new engineers use.' },
    ],
  },
};

const flaggedPangram = (text: string, label = 'AI-assisted', human = 0.75) => ({
  json: {
    headline: 'AI Assisted',
    fraction_human: human,
    fraction_ai_assisted: 1 - human,
    fraction_ai: 0,
    num_ai_segments: 0,
    num_ai_assisted_segments: 1,
    windows: [{ text, label, ai_assistance_score: 0.62 }],
  },
});

const makeLayer = (
  model: ReturnType<typeof Model.fakeModel>,
  pangram: ReturnType<typeof Jobs.fakePangram>,
) =>
  Jobs.JobsTest(
    Jobs.fakeBoards(),
    model.layer,
    Jobs.noSources(),
    Decision.DecisionModelNotConnected,
    Jobs.fakeCareersPages(),
    pangram,
  );

test('repairs an AI-flagged bullet through grounded rewrites until Pangram confirms 100% human-written, and feeds profile.voice to writer prompts', async () => {
  const model = Model.fakeModel();
  const pangram = Jobs.fakePangram(true);

  model.answer(
    rating,
    {
      json: {
        slots: [
          { slotId: 'S1', part: 'Action', text: 'Led private incident reviews for 8 staff.' },
          {
            slotId: 'S2',
            part: 'Result',
            text: 'Cut the queue backlog by 40 percent in one quarter.',
          },
          {
            slotId: 'S3',
            part: 'Action',
            text: 'Wrote the on-call guide that new engineers use.',
          },
        ],
      },
    },
    {
      json: {
        summary: [
          {
            text: 'Platform Engineer at Quillfeather Systems since Jan 2021; cut queue backlogs 40%.',
            bullets: ['B2'],
          },
        ],
      },
    },
    supported,
    {
      json: {
        slots: [{ slotId: 'S2', part: 'Result', text: 'Cut queue backlog 40% in one quarter' }],
      },
    },
    supported,
  );

  pangram.answer(
    flaggedPangram('Cut the queue backlog by 40 percent in one quarter.', 'Moderately AI-assisted'),
    humanPangram,
  );

  const resume = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBankAndProfile;
      yield* act(addJobServer, {
        id: 'j1',
        url: '',
        read: false,
        company: 'Brindlewood Maps',
        title: 'Platform Engineer',
        place: 'Oslo',
        posting: 'Run the platform queues.',
        at: nextAt(),
      });
      yield* runJobs;
      yield* act(writeResumeServer, { id: 'j1', at: nextAt() });
      yield* runJobs;
      return yield* Resumes.findResume(yield* SyncDb.Database, org, 'j1');
    }).pipe(Effect.provide(makeLayer(model, pangram))),
  );

  expect(resume?.state).toBe('ready');
  expect(resume?.lines.map((line) => line.text)).toEqual([
    'Platform Engineer at Quillfeather Systems since Jan 2021; cut queue backlogs 40%.',
    'Led private incident reviews for 8 staff.',
    'Cut queue backlog 40% in one quarter',
    'Wrote the on-call guide that new engineers use.',
  ]);
  expect(pangram.texts).toHaveLength(2);
  expect(pangram.texts[0]).toContain('Cut the queue backlog by 40 percent in one quarter.');
  expect(pangram.texts[1]).toContain('Cut queue backlog 40% in one quarter');

  expect(String(model.requests[1]?.question)).toContain('Voice and cadence guidance');
  expect(String(model.requests[2]?.question)).toContain('Voice and cadence guidance');
  const repairPrompt = String(model.requests[4]?.question);
  expect(repairPrompt).toContain('AI-prose detector flagged this draft (Moderately AI-assisted');
  expect(repairPrompt).toContain('Slot S2');
  expect(repairPrompt).not.toContain('Slot S1');
  expect(repairPrompt).not.toContain('Slot S3');
});

test('fails closed without overwriting prior ready lines when a resume stays below 100% human-written or Pangram returns 402 key-refused, and never lets ungrounded repair numbers through', async () => {
  const model = Model.fakeModel();
  const pangram = Jobs.fakePangram(true);
  const flagged = flaggedPangram(
    'Cut the queue backlog by 40 percent in one quarter.',
    'AI-assisted',
    0.4,
  );

  model.answer(
    generalSlots,
    noSummary,
    generalSlots,
    noSummary,
    {
      json: {
        slots: [{ slotId: 'S1', part: 'Result', text: 'Cut queue backlog 99% in one quarter' }],
      },
    },
    {
      json: {
        slots: [
          { slotId: 'S1', part: 'Result', text: 'Cut queue backlog 40% in a single quarter' },
        ],
      },
    },
    supported,
    generalSlots,
    noSummary,
  );

  pangram.answer(humanPangram, flagged, flagged, flagged, {
    problem: 'key-refused',
    detail: 'Pangram answered HTTP 402.',
  });

  const outcomes = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBankAndProfile;
      const db = yield* SyncDb.Database;
      const runGeneral = Effect.gen(function* () {
        yield* act(writeResumeServer, { id: Resume.generalResumeId, at: nextAt() });
        yield* runJobs;
        return yield* Resumes.findResume(db, org, Resume.generalResumeId);
      });
      return {
        first: yield* runGeneral,
        rejected: yield* runGeneral,
        noCredits: yield* runGeneral,
      };
    }).pipe(Effect.provide(makeLayer(model, pangram))),
  );

  expect(outcomes.first?.state).toBe('ready');
  expect(pangram.texts.every((text) => !text.includes('private incident reviews'))).toBe(true);
  expect(pangram.texts.every((text) => !text.includes('99%'))).toBe(true);
  expect(outcomes.rejected).toMatchObject({
    state: 'failed',
    problem: 'rejected',
    lines: outcomes.first?.lines ?? [],
  });
  expect(outcomes.noCredits).toMatchObject({
    state: 'failed',
    problem: 'key-refused',
    lines: outcomes.first?.lines ?? [],
  });
});

test('rejects sub-100% epsilon scores, preserves covered posting points during repair at role ceilings, and detects contact changes in versionOf', async () => {
  const model = Model.fakeModel();
  const pangram = Jobs.fakePangram(true);
  const nearOneFlagged = {
    json: {
      headline: 'Nearly Human',
      fraction_human: 1 - 5e-7,
      fraction_ai_assisted: 0,
      fraction_ai: 5e-7,
      num_ai_segments: 0,
      num_ai_assisted_segments: 0,
      windows: [{ text: 'Cut the queue backlog by 40 percent in one quarter.', label: 'Human' }],
    },
  };
  const combinedFlagged = flaggedPangram(
    'Cut the queue backlog by 40 percent in one quarter and wrote the on-call guide',
  );

  model.answer(
    generalSlots,
    noSummary,
    generalSlots,
    noSummary,
    generalSlots,
    generalSlots,
    {
      json: {
        slots: [{ slotId: 'S1', part: 'Result', text: 'Cut queue backlog 40% in one quarter' }],
      },
    },
    supported,
    {
      json: {
        slots: [
          {
            slotId: 'S1',
            part: 'Result',
            text: 'Cut queue backlog 40% in one quarter; wrote the on-call guide',
          },
        ],
      },
    },
    supported,
  );

  pangram.answer(
    humanPangram,
    nearOneFlagged,
    nearOneFlagged,
    nearOneFlagged,
    combinedFlagged,
    combinedFlagged,
    humanPangram,
  );

  const result = await Effect.runPromise(
    Effect.gen(function* () {
      yield* seedBankAndProfile;
      const db = yield* SyncDb.Database;
      yield* act(writeResumeServer, { id: Resume.generalResumeId, at: nextAt() });
      yield* runJobs;
      const ready = yield* Resumes.findResume(db, org, Resume.generalResumeId);
      yield* act(writeResumeServer, { id: Resume.generalResumeId, at: nextAt() });
      yield* runJobs;
      const epsilonRejected = yield* Resumes.findResume(db, org, Resume.generalResumeId);

      const sources = yield* WriteResumeCommit.resumeSourcesOf(db, org, 'job-1');
      const grounding = ResumeGrounding.groundingOf({ ...sources.bank, profile: sources.profile });
      const factIds = ['f-backlog', 'f-guide'];
      const initialBullet = {
        part: 'Result' as const,
        text: 'Cut the queue backlog by 40 percent in one quarter and wrote the on-call guide',
        factIds,
        basis: ResumeGrounding.basisOf(grounding.sourcesOf({ part: 'Result', factIds }) ?? []),
      };
      const job = { title: 'Platform Engineer', company: 'Ceiling Corp' };
      const repaired = yield* ResumeHuman.enforceStrictlyHumanResume({
        summary: [],
        bullets: [initialBullet],
        plan: {
          slots: [
            {
              slotId: 'S1',
              roleId: 'r1',
              projectId: 'p1',
              projectName: 'Payments queue',
              factIds,
              facts: [
                'Cut the queue backlog by 40 percent in one quarter.',
                'Wrote the on-call guide that new engineers use.',
              ],
              technologies: [],
              isDailyMeasure: false,
              coveredPointTexts: ['Cut queue backlogs', 'Write on-call guides'],
              adjacentPointTexts: [],
              reason: 'point',
            },
          ],
          budgets: [{ parent: 'role:r1', min: 1, max: 1, ceiling: 1 }],
        },
        writeContext: {
          bank: sources.bank,
          job,
          vocabulary: [],
          grounding,
          profile: sources.profile,
        },
        fullProfile: sources.fullProfile,
        postingSkillKeys: [],
        coveredPoints: [
          { kind: 'duty', text: 'Cut queue backlogs', status: 'found', factIds: ['f-backlog'] },
          { kind: 'duty', text: 'Write on-call guides', status: 'found', factIds: ['f-guide'] },
        ],
        summaryPromptOf: (bullets) => ({
          job,
          rating: '',
          headline: sources.profile.headline,
          pitch: sources.profile.pitch,
          roles: [],
          since: '',
          credentials: [],
          bullets,
        }),
        grounding,
        profile: sources.profile,
      });

      const contact = { name: 'Robin Vale', phone: '', place: 'Oslo', links: [] };
      const v1 = WriteResumeCommit.versionOf(sources.bank, sources.profile, {
        ...contact,
        email: 'old@example.com',
      });
      const v2 = WriteResumeCommit.versionOf(sources.bank, sources.profile, {
        ...contact,
        email: 'new@example.com',
      });
      return { ready, epsilonRejected, repaired, v1, v2 };
    }).pipe(Effect.provide(makeLayer(model, pangram))),
  );

  expect(result.ready?.state).toBe('ready');
  expect(result.epsilonRejected).toMatchObject({
    state: 'failed',
    problem: 'rejected',
    lines: result.ready?.lines ?? [],
  });
  expect(result.repaired.problem).toBe('');
  expect(result.repaired.lines[0]?.text).toBe(
    'Cut queue backlog 40% in one quarter; wrote the on-call guide',
  );
  expect(result.repaired.lines[0]?.factIds).toEqual(['f-backlog', 'f-guide']);
  expect(result.v1).not.toBe(result.v2);
});
