import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { testActor } from '@repo/identity/testing/actor';
import { addCompanyServer } from '@repo/jobs/commands/add-company.server';
import { editPreferencesServer } from '@repo/jobs/commands/edit-preferences.server';
import { pullNowServer } from '@repo/jobs/commands/pull-now.server';
import { boardUrlOf } from '@repo/jobs/contract/boards';
import { pullBoards } from '@repo/jobs/jobs/pull-boards';
import { checkModel, rateJobs, rateNewJobs } from '@repo/jobs/jobs/rate-job';
import { readCatalog } from '@repo/jobs/jobs/read-catalog';
import { readHackerNews } from '@repo/jobs/jobs/read-hn';
import { readPosting } from '@repo/jobs/jobs/read-posting';
import { readX } from '@repo/jobs/jobs/read-x';
import { jobsBoardOpenings } from '@repo/jobs/repo/board-openings-schema';
import { readFits } from '@repo/jobs/repo/fits';
import { readJobs } from '@repo/jobs/repo/jobs';
import { jobsBoardSummaries } from '@repo/jobs/repo/schema';
import { readScreened } from '@repo/jobs/repo/screened';
import { catalogOf } from '@repo/jobs/service/catalog';
import { bundledDirectoryBoards } from '@repo/jobs/service/directory-boards';
import type { HnComment } from '@repo/jobs/service/hn-comments';
import type { XPost } from '@repo/jobs/service/x-posts';
import { runOnce } from '@repo/jobs/testing/discovery';
import { greenhouseJson, hnCommentHtml } from '@repo/jobs/testing/fixtures';
import { JobsTest, fakeBoards, fakeHackerNews, fakeX, noSources } from '@repo/jobs/testing/jobs';
import type { DecisionAnswer, DecisionState } from '@repo/model/service/decision-model';
import { fakeDecisionModel } from '@repo/model/testing/decision';
import { ModelNotConnected } from '@repo/model/testing/model';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import { runDueJobs } from '@repo/sync/runtime/job-runner.server';
import { Database } from '@repo/sync/service/database';
import { EventLog } from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Effect } from 'effect';

const org = testActor.organizationId;
let stamp = 0;
const nextAt = () => new Date(Date.UTC(2026, 11, 13, 12, 0, stamp++)).toISOString();

function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog;
    return yield* log.commit(org, `laya-triage:${stamp++}`, (tx) =>
      change.run({ at: nextAt(), ...input }, { db: tx, actor: testActor }),
    );
  });
}

const jobs = [
  pullBoards,
  readPosting,
  rateJobs,
  rateNewJobs,
  checkModel,
  readCatalog,
  readHackerNews,
  readX,
];
const runJobs = runDueJobs<JobServicesOf<typeof jobs>>(jobs);

const seedProfile = Effect.gen(function* () {
  yield* act(addRoleServer, {
    id: 'r1',
    employer: 'Quillfeather',
    title: 'Senior Software Engineer',
    start: '2021-01',
  });
  yield* act(addProjectServer, { id: 'p1', roleId: 'r1', name: 'Core API' });
  yield* act(addFactServer, {
    id: 'f1',
    projectId: 'p1',
    text: 'Built distributed TypeScript services.',
  });
});

function choice(
  selected: string,
  probs: Readonly<Record<string, number>>,
  confidence = 0.92,
): Readonly<Record<string, DecisionAnswer>> {
  return {
    job_family: {
      type: 'choice',
      choice: selected,
      probabilities: probs,
      confidence,
      answerConfidence: confidence,
    },
  };
}

function layaSoftwareEvaluator(state: DecisionState) {
  if (typeof state === 'string') {
    return choice('other', { other: 0.9 });
  }
  if ('target_titles' in state || 'roles' in state || 'headline' in state) {
    return choice('software_engineering', { software_engineering: 0.96, data_ml_ai: 0.04 });
  }
  const title = (state.title ?? '').toLowerCase();
  if (
    title.includes('assistant') ||
    title.includes('receptionist') ||
    title.includes('account executive')
  ) {
    return choice('admin_support_operations', {
      admin_support_operations: 0.96,
      software_engineering: 0.01,
    });
  }
  if (title.includes('software') || title.includes('platform') || title.includes('frontend')) {
    return choice('software_engineering', { software_engineering: 0.93, data_ml_ai: 0.05 });
  }
  return choice('other', { other: 0.9 });
}

test('pullBoards gates off-target postings into jobs_screened, caches repeats, invalidates on edit/profile, and leaves summaries complete', async () => {
  const boards = fakeBoards();
  const board = 'https://job-boards.greenhouse.io/ottermile';
  boards.answer(
    board,
    greenhouseJson('ottermile', [
      {
        id: '101',
        title: 'Senior Software Engineer',
        place: 'Remote',
        html: '<p>Build TypeScript APIs.</p>',
      },
      {
        id: '102',
        title: 'Office Assistant',
        place: 'Oslo',
        html: '<p>Manage office supplies.</p>',
      },
    ]),
  );
  const decision = fakeDecisionModel(layaSoftwareEvaluator);

  const res = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database;
      yield* seedProfile;
      yield* act(editPreferencesServer, { titleWords: [], at: nextAt() });
      yield* act(addCompanyServer, { id: 'c1', name: 'Ottermile', boardUrl: board });
      yield* runJobs;
      yield* runJobs;

      const afterFirstPull = {
        jobs: (yield* readJobs(db, org)).jobs,
        fits: yield* readFits(db, org),
        screened: yield* readScreened(db, org),
        summaries: (yield* db.select().from(jobsBoardSummaries)).filter(
          (s) => s.organizationId === org,
        ),
        openings: (yield* db.select().from(jobsBoardOpenings)).filter(
          (o) => o.organizationId === org,
        ),
        batchesAfterFirst: decision.batches.length,
      };

      // Repeat pull with unchanged rejected posting should hit jobs_screened cache (0 Laya batches).
      yield* act(pullNowServer, {});
      yield* runJobs;
      const batchesAfterRepeat = decision.batches.length;

      // Change posting content -> re-screens; still rejected and cached under new contentHash.
      boards.answer(
        board,
        greenhouseJson('ottermile', [
          {
            id: '101',
            title: 'Senior Software Engineer',
            place: 'Remote',
            html: '<p>Build TypeScript APIs.</p>',
          },
          {
            id: '102',
            title: 'Office Assistant',
            place: 'Oslo',
            html: '<p>Coordinate calendar and mail.</p>',
          },
        ]),
      );
      yield* act(pullNowServer, {});
      yield* runJobs;
      const batchesAfterContentChange = decision.batches.length;

      // Change profile preferences -> invalidates cache via new profileVersion.
      yield* act(editPreferencesServer, { titleWords: ['engineer', 'assistant'], at: nextAt() });
      yield* act(pullNowServer, {});
      yield* runJobs;
      const batchesAfterProfileChange = decision.batches.length;

      return {
        afterFirstPull,
        batchesAfterRepeat,
        batchesAfterContentChange,
        batchesAfterProfileChange,
        finalJobs: (yield* readJobs(db, org)).jobs,
      };
    }).pipe(Effect.provide(JobsTest(boards, ModelNotConnected, noSources(), decision.layer))),
  );

  expect(res.afterFirstPull.jobs.map((job) => job.title)).toEqual(['Senior Software Engineer']);
  expect(res.afterFirstPull.fits).toHaveLength(1);
  expect(res.afterFirstPull.fits[0]).toMatchObject({
    depth: 'quick',
    confidence: 92,
    state: 'rated',
  });
  expect(res.afterFirstPull.screened).toHaveLength(2);
  expect(res.afterFirstPull.screened.find((r) => r.postingKey.endsWith(':102'))?.decision).toBe(
    'reject',
  );
  expect(res.afterFirstPull.summaries[0]?.totalOpenings).toBe(2);
  expect(res.afterFirstPull.openings).toHaveLength(2);

  expect(res.afterFirstPull.batchesAfterFirst).toBe(1);
  expect(res.batchesAfterRepeat).toBe(1);
  expect(res.batchesAfterContentChange).toBe(2);
  expect(res.batchesAfterProfileChange).toBe(3);
  expect(res.finalJobs.map((job) => job.title)).toEqual(['Senior Software Engineer']);
});

test('readCatalog, readHackerNews, and readX gate off-target postings while preserving board openings and quick fits', async () => {
  const dirEntry = bundledDirectoryBoards.find((entry) => entry.board.provider === 'greenhouse');
  if (!dirEntry) {
    throw new Error('Expected at least one Greenhouse directory board.');
  }
  const dirUrl = boardUrlOf(dirEntry.board);
  const boards = fakeBoards();
  boards.answer(
    dirUrl,
    greenhouseJson(dirEntry.board.name, [
      {
        id: '201',
        title: 'Platform Software Engineer',
        place: 'Remote',
        html: '<p>Run cloud infra.</p>',
      },
      { id: '202', title: 'Office Assistant', place: 'Remote', html: '<p>Greet guests.</p>' },
    ]),
  );
  const catalog = catalogOf(
    `${dirEntry.board.provider}\t${dirEntry.board.name}\t${dirEntry.company}`,
  );
  const hn = fakeHackerNews();
  const thread = { id: '900', createdAt: Math.floor(Date.now() / 1000) - 60 * 60 };
  hn.setThread(thread);
  const comments: ReadonlyArray<HnComment> = [
    {
      id: '301',
      author: 'p1',
      html: hnCommentHtml.severalTitles,
      createdAt: thread.createdAt + 60,
    },
    {
      id: '302',
      author: 'p2',
      html: 'QuillAdmin | Office Assistant &amp; Frontend Coordinator | Remote | Manage office supplies and reception.',
      createdAt: thread.createdAt + 120,
    },
  ];
  hn.setComments(comments);

  const x = fakeX();
  const posts: ReadonlyArray<XPost> = [
    {
      id: '1900000000000000001',
      text: 'Hiring a Senior Frontend Software Engineer to build React apps.',
      createdAt: '2026-12-01T10:00:00.000Z',
      authorName: 'A',
      username: 'a',
      links: [],
    },
    {
      id: '1900000000000000002',
      text: 'Hiring an Office Assistant and Frontend Receptionist for our New York office.',
      createdAt: '2026-12-01T10:01:00.000Z',
      authorName: 'B',
      username: 'b',
      links: [],
    },
  ];
  x.setPosts(posts);

  const decision = fakeDecisionModel(layaSoftwareEvaluator);
  const sources = { ...noSources(), catalog, hn, x };

  const out = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database;
      yield* seedProfile;
      yield* act(editPreferencesServer, {
        titleWords: ['engineer', 'office', 'frontend'],
        at: nextAt(),
      });
      yield* runOnce(readCatalog);
      yield* runOnce(readHackerNews);
      yield* runOnce(readX);
      return {
        jobs: (yield* readJobs(db, org)).jobs,
        fits: yield* readFits(db, org),
        openings: (yield* db.select().from(jobsBoardOpenings)).filter(
          (o) => o.organizationId === org,
        ),
      };
    }).pipe(Effect.provide(JobsTest(boards, undefined, sources, decision.layer))),
  );

  expect(out.jobs.some((job) => job.title.toLowerCase().includes('assistant'))).toBe(false);
  expect(out.jobs.map((job) => job.foundBy).toSorted()).toEqual(['catalog', 'hn', 'x']);
  expect(out.fits).toHaveLength(3);
  expect(out.fits.every((fit) => fit.depth === 'quick')).toBe(true);
  expect(out.openings).toHaveLength(2);
});
