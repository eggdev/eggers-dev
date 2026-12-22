import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import * as Actor from '@repo/identity/testing/actor';
import { addCompanyServer } from '@repo/jobs/commands/add-company.server';
import { editPreferencesServer } from '@repo/jobs/commands/edit-preferences.server';
import * as Discovered from '@repo/jobs/jobs/discovered';
import type { Found } from '@repo/jobs/jobs/discovered';
import * as PullBoards from '@repo/jobs/jobs/pull-boards';
import * as ReadCatalog from '@repo/jobs/jobs/read-catalog';
import * as Jobs from '@repo/jobs/repo/jobs';
import * as Catalog from '@repo/jobs/service/catalog';
import * as Discovery from '@repo/jobs/testing/discovery';
import * as Fixtures from '@repo/jobs/testing/fixtures';
import * as Jobs2 from '@repo/jobs/testing/jobs';
import type { DecisionAnswer, DecisionState } from '@repo/model/service/decision-model';
import * as Decision from '@repo/model/testing/decision';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import * as JobRunnerServer from '@repo/sync/runtime/job-runner.server';
import * as Database2 from '@repo/sync/service/database';
import * as EventLog2 from '@repo/sync/service/event-log';
import type { JobServicesOf } from '@repo/sync/service/jobs';
import { Effect, Layer } from 'effect';

const org = Actor.testActor.organizationId;
let seq = 0;
const nextAt = () => new Date(Date.UTC(2026, 11, 13, 18, 0, seq++)).toISOString();

function act<R>(change: ServerChange<R>, input: object) {
  return Effect.gen(function* () {
    const log = yield* EventLog2.EventLog;
    return yield* log.commit(org, `r3:${seq++}`, (tx) =>
      change.run({ at: nextAt(), ...input }, { db: tx, actor: Actor.testActor }),
    );
  });
}

const seedBank = Effect.gen(function* () {
  yield* act(addRoleServer, {
    id: 'r1',
    employer: 'Quillfeather',
    title: 'Software Engineer',
    start: '2021-01',
  });
  yield* act(addProjectServer, { id: 'p1', roleId: 'r1', name: 'Core API' });
  yield* act(addFactServer, {
    id: 'f1',
    projectId: 'p1',
    text: 'Built TypeScript services for production APIs.',
  });
});

function choice(
  selected: string,
  probs: Readonly<globalThis.Record<string, number>>,
  confidence = 0.9,
): Readonly<globalThis.Record<string, DecisionAnswer>> {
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

function layaEvaluator(state: DecisionState) {
  if (typeof state === 'string') {
    return choice('other', { other: 0.9 });
  }
  if ('target_titles' in state || 'roles' in state || 'headline' in state) {
    return choice('software_engineering', { software_engineering: 0.95, data_ml_ai: 0.05 });
  }
  return choice('software_engineering', { software_engineering: 0.9, data_ml_ai: 0.1 }, 0.85);
}

function withFailOnSecondAdd(baseLayer: ReturnType<typeof Jobs2.JobsTest>) {
  let injectFault = false;
  let addCount = 0;
  const wrap = Layer.effect(
    EventLog2.EventLog,
    Effect.gen(function* () {
      const inner = yield* EventLog2.EventLog;
      return {
        ...inner,
        commit: (organizationId, transactionId, write) => {
          if (injectFault && transactionId.includes(':add:')) {
            addCount += 1;
            if (addCount === 2) {
              return Effect.fail(new Error('Simulated mid-write interruption after chunk 0'));
            }
          }
          return inner.commit(organizationId, transactionId, write);
        },
      };
    }),
  );
  return {
    enableFault: () => {
      injectFault = true;
      addCount = 0;
    },
    disableFault: () => {
      injectFault = false;
    },
    layer: Layer.provideMerge(wrap, baseLayer),
  };
}

const runPullOnce = (companyId: string, jobId: string) =>
  PullBoards.pullBoards.execute(
    { companyId },
    {
      jobId,
      organizationId: org,
      attempt: 1,
      commit: () => Effect.die(new Error('pullBoards commits through commitAsSystem.')),
    },
  );

const replayLongText =
  'Build distributed TypeScript systems and resilient APIs in production. '.repeat(250);
const replayLongHtml = `<p>${replayLongText}</p>`;
const replayCount = 70;
const makeReplayPostings = (offset: number) =>
  globalThis.Array.from({ length: replayCount }, (_, idx) => ({
    id: String(offset + idx),
    title: `Software Engineer ${idx}`,
    place: 'Remote',
    html: replayLongHtml,
  }));

test('readCatalog replays all postings after Part-0 interruption despite shifted chunk boundaries', async () => {
  const catalogUrl = 'https://boards.greenhouse.io/megacorp';
  const boards = Jobs2.fakeBoards();
  boards.answer(catalogUrl, Fixtures.greenhouseJson('megacorp', makeReplayPostings(50_000)));
  const decision = Decision.fakeDecisionModel(layaEvaluator);

  const catFault = withFailOnSecondAdd(
    Jobs2.JobsTest(
      boards,
      undefined,
      { ...Jobs2.noSources(), catalog: Catalog.catalogOf('greenhouse\tmegacorp\tMegaCorp') },
      decision.layer,
    ),
  );
  const catOut = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      yield* seedBank;
      yield* act(editPreferencesServer, { titleWords: ['engineer'] });
      catFault.enableFault();
      yield* Discovery.runOnce(ReadCatalog.readCatalog, 'cat-crash-1');
      const midCount = (yield* Jobs.readJobs(db, org)).jobs.length;
      catFault.disableFault();
      yield* Discovery.runOnce(ReadCatalog.readCatalog, 'cat-crash-1');
      const finalCount = (yield* Jobs.readJobs(db, org)).jobs.length;
      return { midCount, finalCount };
    }).pipe(Effect.provide(catFault.layer)),
  );
  expect(catOut.midCount).toBeGreaterThan(0);
  expect(catOut.midCount).toBeLessThan(replayCount);
  expect(catOut.finalCount).toBe(replayCount);
});

test('pullBoards replays all postings after Part-0 interruption despite shifted chunk boundaries', async () => {
  const pullUrl = 'https://job-boards.greenhouse.io/giantco';
  const boards = Jobs2.fakeBoards();
  boards.answer(pullUrl, Fixtures.greenhouseJson('giantco', makeReplayPostings(60_000)));
  const decision = Decision.fakeDecisionModel(layaEvaluator);

  const pullCrashFault = withFailOnSecondAdd(
    Jobs2.JobsTest(boards, undefined, Jobs2.noSources(), decision.layer),
  );
  const pullCrashOut = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      yield* seedBank;
      yield* act(addCompanyServer, { id: 'c1', name: 'GiantCo', boardUrl: pullUrl });
      pullCrashFault.enableFault();
      yield* runPullOnce('c1', 'pull-crash-1');
      const midCount = (yield* Jobs.readJobs(db, org)).jobs.length;
      pullCrashFault.disableFault();
      yield* runPullOnce('c1', 'pull-crash-1');
      const finalCount = (yield* Jobs.readJobs(db, org)).jobs.length;
      return { midCount, finalCount };
    }).pipe(Effect.provide(pullCrashFault.layer)),
  );
  expect(pullCrashOut.midCount).toBeGreaterThan(0);
  expect(pullCrashOut.midCount).toBeLessThan(replayCount);
  expect(pullCrashOut.finalCount).toBe(replayCount);
});

test('commitFound replays all postings after Part-0 interruption despite shifted chunk boundaries', async () => {
  const decision = Decision.fakeDecisionModel(layaEvaluator);
  const foundItems: Found[] = globalThis.Array.from({ length: replayCount }, (_, idx) => ({
    source: 'hn',
    postingKey: `hn:crash-${idx}`,
    company: `Startup ${idx}`,
    title: `Backend Engineer ${idx}`,
    place: 'Remote',
    posting: replayLongText,
    url: `https://news.ycombinator.com/item?id=${idx}`,
    postedAt: '2026-12-13T10:00:00.000Z',
    closesAt: '',
    workplace: 'Remote',
    employment: 'Full-time',
    department: 'Engineering',
    pay: '',
  }));
  const foundFault = withFailOnSecondAdd(
    Jobs2.JobsTest(Jobs2.fakeBoards(), undefined, Jobs2.noSources(), decision.layer),
  );
  const foundOut = await Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      yield* seedBank;
      foundFault.enableFault();
      yield* Effect.exit(
        Discovered.commitFound(org, 'jobs/hn:crash-1', foundItems, yield* Discovered.now),
      );
      const midCount = (yield* Jobs.readJobs(db, org)).jobs.length;
      foundFault.disableFault();
      yield* Discovered.commitFound(org, 'jobs/hn:crash-1', foundItems, yield* Discovered.now);
      const finalCount = (yield* Jobs.readJobs(db, org)).jobs.length;
      return { midCount, finalCount };
    }).pipe(Effect.provide(foundFault.layer)),
  );
  expect(foundOut.midCount).toBeGreaterThan(0);
  expect(foundOut.midCount).toBeLessThan(replayCount);
  expect(foundOut.finalCount).toBe(replayCount);
});

function verifyUnlist(source: 'pull' | 'catalog', sources = Jobs2.noSources()) {
  const multibyteNotes = '日本語テスト🚀✨'.repeat(950);
  const nowDate = new Date('2026-12-13T12:00:00.000Z');
  const boards = Jobs2.fakeBoards();
  const watchedUrl = 'https://job-boards.greenhouse.io/notesco';
  const catalogUrl = 'https://boards.greenhouse.io/notescat';
  boards.answer(watchedUrl, Fixtures.greenhouseJson('notesco', []));
  boards.answer(catalogUrl, Fixtures.greenhouseJson('notescat', []));

  const commitSizes: number[] = [];
  const trackedLayer = Layer.provideMerge(
    Layer.effect(
      EventLog2.EventLog,
      Effect.gen(function* () {
        const inner = yield* EventLog2.EventLog;
        return {
          ...inner,
          commit: (organizationId, transactionId, write) =>
            inner.commit(organizationId, transactionId, (tx) =>
              write(tx).pipe(
                Effect.tap((changes) =>
                  Effect.sync(() => {
                    if (transactionId.includes(':gone:')) {
                      commitSizes.push(Buffer.byteLength(JSON.stringify(changes), 'utf-8'));
                    }
                  }),
                ),
              ),
            ),
        };
      }),
    ),
    Jobs2.JobsTest(boards, undefined, sources),
  );
  return Effect.runPromise(
    Effect.gen(function* () {
      const db = yield* Database2.Database;
      if (source === 'pull') {
        yield* act(addCompanyServer, { id: 'c1', name: 'NotesCo', boardUrl: watchedUrl });
        yield* JobRunnerServer.runDueJobs<JobServicesOf<[typeof PullBoards.pullBoards]>>([
          PullBoards.pullBoards,
        ]);
      } else {
        yield* act(editPreferencesServer, { titleWords: ['engineer'] });
      }
      for (let idx = 0; idx < 350; idx += 1) {
        const postingKey = `${source === 'pull' ? 'greenhouse:notesco' : 'greenhouse:notescat'}:${idx}`;
        yield* Jobs.saveJob(db, {
          ...Jobs.unappliedJob,
          id: `${source}:${postingKey}`,
          organizationId: org,
          company: source === 'pull' ? 'NotesCo' : 'NotesCat',
          title: `Software Engineer ${idx}`,
          place: 'Remote',
          posting: '<p>Build cloud APIs.</p>',
          url: `https://example.com/${idx}`,
          source,
          postingKey,
          companyId: source === 'pull' ? 'c1' : '',
          stage: 'Saved',
          listed: true,
          readState: 'done',
          readProblem: '',
          notes: multibyteNotes,
          foundAt: nowDate,
          updatedAt: nowDate,
        });
      }
      yield* source === 'pull'
        ? runPullOnce('c1', 'unlist-pull')
        : Discovery.runOnce(ReadCatalog.readCatalog, 'unlist-cat');
      const stored = (yield* Jobs.readJobs(db, org)).jobs;
      return {
        total: stored.length,
        stillListed: stored.filter((j) => j.listed).length,
        chunkCount: commitSizes.length,
        maxBytes: Math.max(...commitSizes),
      };
    }).pipe(Effect.provide(trackedLayer)),
  );
}

test('pullBoards unlists 350 jobs with 9,500-char multibyte notes under 2 MiB per sync event', async () => {
  const pullResult = await verifyUnlist('pull');
  expect(pullResult.total).toBe(350);
  expect(pullResult.stillListed).toBe(0);
  expect(pullResult.chunkCount).toBeGreaterThan(5);
  expect(pullResult.maxBytes).toBeLessThan(2_000_000);
});

test('readCatalog unlists 350 jobs with 9,500-char multibyte notes under 2 MiB per sync event', async () => {
  const catResult = await verifyUnlist('catalog', {
    ...Jobs2.noSources(),
    catalog: Catalog.catalogOf('greenhouse\tnotescat\tNotesCat'),
  });
  expect(catResult.total).toBe(350);
  expect(catResult.stillListed).toBe(0);
  expect(catResult.chunkCount).toBeGreaterThan(5);
  expect(catResult.maxBytes).toBeLessThan(2_000_000);
});
