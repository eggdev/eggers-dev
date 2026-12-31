import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import * as ResumeGrounding from '@repo/jobs/contract/resume-grounding';
import * as WriteResumeCommit from '@repo/jobs/jobs/write-resume-commit';
import * as ResumeHuman from '@repo/jobs/service/resume-human';
import * as Discovery from '@repo/jobs/testing/discovery';
import * as Jobs from '@repo/jobs/testing/jobs';
import * as Decision from '@repo/model/testing/decision';
import * as Model from '@repo/model/testing/model';
import { editProfileServer } from '@repo/profile/commands/edit-profile.server';
import * as SyncDb from '@repo/sync/service/database';
import { Effect } from 'effect';

const { act, nextAt, org } = Discovery;

test('partial repair across multiple roles never overwrites an unflagged bullet or exceeds a role ceiling', async () => {
  const model = Model.fakeModel();
  const pangram = Jobs.fakePangram(true);

  // Round 1: S1 drops f-guide (which would force coveredLines to steal r2's backfill and put a 2nd bullet on r1 past ceiling 1),
  // while S4 cleanly rewrites f-api. Round 2: S1 preserves both f-backlog and f-guide.
  model.answer(
    {
      json: {
        slots: [
          { slotId: 'S1', part: 'Result', text: 'Cut queue backlog 40% in one quarter' },
          { slotId: 'S4', part: 'Action', text: 'Shipped the v2 webhook API' },
        ],
      },
    },
    {
      json: {
        checks: [
          { line: 1, verdict: 'supported', phrase: '' },
          { line: 2, verdict: 'supported', phrase: '' },
        ],
      },
    },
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
    { json: { checks: [{ line: 1, verdict: 'supported', phrase: '' }] } },
  );

  const flaggedBoth = {
    json: {
      headline: 'AI Assisted',
      fraction_human: 0.5,
      fraction_ai_assisted: 0.5,
      fraction_ai: 0,
      num_ai_segments: 0,
      num_ai_assisted_segments: 2,
      windows: [
        {
          text: 'Cut the queue backlog by 40 percent in one quarter and wrote the on-call guide',
          label: 'AI-assisted',
        },
        { text: 'Built the v2 webhook API for partner deliveries.', label: 'AI-assisted' },
      ],
    },
  };
  const flaggedFirstOnly = {
    json: {
      headline: 'AI Assisted',
      fraction_human: 0.75,
      fraction_ai_assisted: 0.25,
      fraction_ai: 0,
      num_ai_segments: 0,
      num_ai_assisted_segments: 1,
      windows: [
        {
          text: 'Cut the queue backlog by 40 percent in one quarter and wrote the on-call guide',
          label: 'AI-assisted',
        },
      ],
    },
  };
  const allHuman = {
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
  pangram.answer(flaggedBoth, flaggedFirstOnly, allHuman);

  const layer = Jobs.JobsTest(
    Jobs.fakeBoards(),
    model.layer,
    Jobs.noSources(),
    Decision.DecisionModelNotConnected,
    Jobs.fakeCareersPages(),
    pangram,
  );

  const outcome = await Effect.runPromise(
    Effect.gen(function* () {
      yield* act(editProfileServer, {
        name: 'Robin Vale',
        headline: 'Platform Engineer',
        pitch: 'Builds queues and storage.',
        at: nextAt(),
      });
      yield* act(addRoleServer, {
        id: 'r1',
        employer: 'Quillfeather',
        title: 'Engineer',
        start: '2023-01',
        at: nextAt(),
      });
      yield* act(addRoleServer, {
        id: 'r2',
        employer: 'Northwind',
        title: 'Engineer',
        start: '2021-01',
        end: '2022-12',
        at: nextAt(),
      });
      yield* act(addProjectServer, { id: 'p1', roleId: 'r1', name: 'Queues', at: nextAt() });
      yield* act(addProjectServer, { id: 'p2', roleId: 'r2', name: 'Storage', at: nextAt() });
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
        id: 'f-backfill',
        projectId: 'p2',
        text: 'Maintained nightly archive jobs.',
        at: nextAt(),
      });
      yield* act(addFactServer, {
        id: 'f-storage',
        projectId: 'p2',
        text: 'Migrated cold object storage without downtime.',
        at: nextAt(),
      });
      yield* act(addFactServer, {
        id: 'f-api',
        projectId: 'p2',
        text: 'Built the v2 webhook API for partner deliveries.',
        at: nextAt(),
      });

      const db = yield* SyncDb.Database;
      const sources = yield* WriteResumeCommit.resumeSourcesOf(db, org, 'job-4');
      const grounding = ResumeGrounding.groundingOf({ ...sources.bank, profile: sources.profile });
      const lineOf = (part: 'Result' | 'Action', text: string, factIds: ReadonlyArray<string>) => ({
        part,
        text,
        factIds,
        basis: ResumeGrounding.basisOf(grounding.sourcesOf({ part, factIds }) ?? []),
      });

      const bullets = [
        lineOf(
          'Result',
          'Cut the queue backlog by 40 percent in one quarter and wrote the on-call guide',
          ['f-backlog', 'f-guide'],
        ),
        lineOf('Action', 'Maintained nightly archive jobs.', ['f-backfill']),
        lineOf('Action', 'Migrated cold object storage without downtime.', ['f-storage']),
        lineOf('Action', 'Built the v2 webhook API for partner deliveries.', ['f-api']),
      ];

      const job = { title: 'Platform Engineer', company: 'TestCo' };
      return yield* ResumeHuman.enforceStrictlyHumanResume({
        summary: [],
        bullets,
        plan: {
          slots: [
            {
              slotId: 'S1',
              roleId: 'r1',
              projectId: 'p1',
              projectName: 'Queues',
              factIds: ['f-backlog', 'f-guide'],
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
            {
              slotId: 'S2',
              roleId: 'r2',
              projectId: 'p2',
              projectName: 'Storage',
              factIds: ['f-backfill'],
              facts: ['Maintained nightly archive jobs.'],
              technologies: [],
              isDailyMeasure: false,
              coveredPointTexts: [],
              adjacentPointTexts: [],
              reason: 'backfill',
            },
            {
              slotId: 'S3',
              roleId: 'r2',
              projectId: 'p2',
              projectName: 'Storage',
              factIds: ['f-storage'],
              facts: ['Migrated cold object storage without downtime.'],
              technologies: [],
              isDailyMeasure: false,
              coveredPointTexts: ['Migrate storage'],
              adjacentPointTexts: [],
              reason: 'point',
            },
            {
              slotId: 'S4',
              roleId: 'r2',
              projectId: 'p2',
              projectName: 'Storage',
              factIds: ['f-api'],
              facts: ['Built the v2 webhook API for partner deliveries.'],
              technologies: [],
              isDailyMeasure: false,
              coveredPointTexts: ['Build webhook API'],
              adjacentPointTexts: [],
              reason: 'point',
            },
          ],
          budgets: [
            { parent: 'role:r1', min: 1, max: 1, ceiling: 1 },
            { parent: 'role:r2', min: 2, max: 3, ceiling: 3 },
          ],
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
          { kind: 'duty', text: 'Migrate storage', status: 'found', factIds: ['f-storage'] },
          { kind: 'duty', text: 'Build webhook API', status: 'found', factIds: ['f-api'] },
        ],
        summaryPromptOf: (b) => ({
          job,
          rating: '',
          headline: sources.profile.headline,
          pitch: sources.profile.pitch,
          roles: [],
          since: '',
          credentials: [],
          bullets: b,
        }),
        grounding,
        profile: sources.profile,
      });
    }).pipe(Effect.provide(layer)),
  );

  expect(outcome.problem).toBe('');
  // Unflagged storage bullet stays intact, S4's partial repair in Round 1 stayed kept, and Role r1 stayed at 1 bullet (<= ceiling 1).
  expect(outcome.lines.map((line) => line.text)).toEqual([
    'Cut queue backlog 40% in one quarter; wrote the on-call guide',
    'Maintained nightly archive jobs.',
    'Migrated cold object storage without downtime.',
    'Shipped the v2 webhook API',
  ]);
});
