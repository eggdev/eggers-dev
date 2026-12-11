import { expect, test } from 'bun:test';

import { addCertificationServer } from '@repo/bank/commands/add-certification.server';
import { addEducationServer } from '@repo/bank/commands/add-education.server';
import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { addTechnologyServer } from '@repo/bank/commands/add-technology.server';
import { markPrivateServer } from '@repo/bank/commands/mark-private.server';
import { testActor } from '@repo/identity/testing/actor';
import { editLinkedInServer } from '@repo/jobs/commands/edit-linkedin.server';
import { writeLinkedInServer } from '@repo/jobs/commands/write-linkedin.server';
import { linkedinLimits } from '@repo/jobs/contract/linkedin';
import { writeLinkedIn } from '@repo/jobs/jobs/write-linkedin';
import { findLinkedIn, saveLinkedIn } from '@repo/jobs/repo/linkedin';
import { JobsTest, fakeBoards } from '@repo/jobs/testing/jobs';
import { Model } from '@repo/model/service/model';
import { fakeModel, ModelNotConnected } from '@repo/model/testing/model';
import { editProfileServer } from '@repo/profile/commands/edit-profile.server';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import { runDueJobs } from '@repo/sync/runtime/job-runner.server';
import { Database } from '@repo/sync/service/database';
import { EventLog } from '@repo/sync/service/event-log';
import { Clock, Deferred, Effect, Fiber, Layer } from 'effect';

const org = testActor.organizationId;
const at = '2026-12-10T12:00:00.000Z';
const headline = 'Platform Engineer';
const pitch = 'I build payment tools.';
const fact = 'Cut payment delays by 40 percent.';
const summary = {
  json: { headline, about: `${pitch}\nI work on payment delays.\nI build queues.` },
};
const entry = {
  json: { overview: 'I build payment tools.', bullets: [fact], factIds: ['f-queue'] },
};
const copy = { headline, about: summary.json.about, text: `${entry.json.overview}\n• ${fact}` };

function act<R>(command: ServerChange<R>, input: object = {}) {
  return Effect.gen(function* () {
    const log = yield* EventLog;
    yield* log.commit(org, crypto.randomUUID(), (db) =>
      command.run({ ...input, at }, { db, actor: testActor }),
    );
  });
}

const read = Effect.gen(function* () {
  return yield* findLinkedIn(yield* Database, org);
});
const runJobs = runDueJobs([writeLinkedIn]);
const write = act(writeLinkedInServer);
const edit = (section: string, text: string, roleId?: string) =>
  act(editLinkedInServer, { section, text, ...(roleId ? { roleId } : {}) });
const mark = (record: string, id: string) => act(markPrivateServer, { record, id, private: true });
const project = (id: string, roleId: string, marker = id, hidden = false) =>
  act(addProjectServer, { id: `p-${id}`, roleId, name: marker, private: hidden });
const addFact = (id: string, projectId: string, text: string) =>
  act(addFactServer, { id: `f-${id}`, projectId: `p-${projectId}`, text });
const seed = Effect.gen(function* () {
  yield* act(editProfileServer, { headline, pitch, voice: 'Hidden voice instructions' });
  yield* act(addRoleServer, {
    id: 'r-queue',
    title: headline,
    employer: 'Quillfeather',
    start: '2024-01',
  });
  yield* project('queue', 'r-queue', 'Payment tools');
  yield* addFact('queue', 'queue', fact);
});

function withJobs<A, E>(
  program: Effect.Effect<A, E, Layer.Success<ReturnType<typeof JobsTest>>>,
  model = ModelNotConnected,
) {
  return Effect.runPromise(program.pipe(Effect.provide(JobsTest(fakeBoards(), model))));
}

test('the command queues only one write, the job publishes grounded copy, and a failed rewrite keeps the last good version', async () => {
  const model = fakeModel();
  model.answer(entry, summary, { problem: 'busy' });
  await withJobs(
    Effect.gen(function* () {
      yield* seed;
      yield* write;
      const writing = yield* read;
      expect(writing).toMatchObject({
        state: 'writing',
        headline: '',
        entries: [],
        bankVersion: '',
      });
      yield* write;
      expect(yield* read).toEqual(writing);
      // The bank's scheduled detection job is in the same outbox but isn't due yet.
      expect(yield* runJobs).toBe(1);
      const ready = yield* read;
      expect(ready).toMatchObject({
        state: 'ready',
        problem: '',
        headline,
        about: copy.about,
        entries: [{ roleId: 'r-queue', factIds: ['f-queue'], text: copy.text }],
      });
      expect(ready?.bankVersion).toBeTruthy();
      yield* write;
      expect(yield* read).toMatchObject({
        ...ready,
        state: 'writing',
        updatedAt: expect.any(Date),
      });
      yield* runJobs;
      expect(yield* read).toMatchObject({
        ...ready,
        state: 'failed',
        problem: 'busy',
        updatedAt: expect.any(Date),
      });
    }),
    model.layer,
  );
  expect(model.requests).toHaveLength(3);
});

test('only public sources reach the writer, and the repair and fallback keep unsupported claims out', async () => {
  const model = fakeModel();
  const badEntry = {
    json: {
      ...entry.json,
      bullets: ['Cut payment delays by 999 percent from HiddenEmployer.'],
    },
  };
  model.answer(
    badEntry,
    badEntry,
    { json: { headline: 'Principal Consultant', about: 'I use Kubernetes.' } },
    { json: { headline: 'Principal Consultant', about: 'I use Kubernetes.' } },
  );
  const result = await withJobs(
    Effect.gen(function* () {
      yield* seed;
      yield* addFact('hidden', 'queue', 'Worked on HiddenFact.');
      yield* mark('fact', 'f-hidden');
      yield* act(addRoleServer, { id: 'r-hidden', employer: 'HiddenEmployer', private: true });
      yield* act(addRoleServer, { id: 'r-omit', employer: 'ExcludedEmployer', resumeRole: 'omit' });
      yield* project('omitted', 'r-omit', 'ExcludedProject');
      yield* addFact('omitted', 'omitted', 'Shipped the ExcludedProject.');
      yield* project('child', 'r-hidden', 'HiddenChild');
      yield* addFact('child', 'child', 'Launched HiddenChild.');
      yield* project('private', 'r-queue', 'HiddenProject', true);
      yield* addFact('private', 'private', 'Launched HiddenProject.');
      yield* act(addTechnologyServer, {
        projectId: 'p-private',
        name: 'Kubernetes',
        key: 'kubernetes',
      });
      yield* act(addEducationServer, {
        id: 'hidden-school',
        school: 'HiddenSchool',
        private: true,
      });
      yield* act(addCertificationServer, {
        id: 'hidden-cert',
        name: 'HiddenCredential',
        private: true,
      });
      yield* act(addCertificationServer, { id: 'open-cert', name: 'Open Credential' });
      yield* write;
      yield* runJobs;
      return yield* read;
    }),
    model.layer,
  );
  expect(result).toMatchObject({
    state: 'ready',
    headline,
    about: pitch,
    entries: [{ text: `• ${fact}`, roleId: 'r-queue', factIds: ['f-queue'] }],
  });
  expect(model.requests).toHaveLength(4);
  expect(model.requests[1]?.question).toContain('999%');
  expect(model.requests[2]?.question).toContain('Open Credential');
  expect(model.requests[3]?.question).toContain('Principal');
  // Repairs share the public evidence; the rejection can name the unsupported token.
  const sources = model.requests
    .slice(0, 3)
    .map(({ question }) => question)
    .join('\n');
  for (const marker of ['Hidden', 'Excluded', 'Kubernetes']) {
    expect(sources).not.toContain(marker);
    expect(JSON.stringify(result)).not.toContain(marker);
  }
});

test.each([
  {
    section: 'headline',
    text: 'h'.repeat(linkedinLimits.headline + 1),
    role: undefined,
    reason: '220 characters',
  },
  {
    section: 'about',
    text: 'a'.repeat(linkedinLimits.about + 1),
    role: undefined,
    reason: 'not valid',
  },
  {
    section: 'entry',
    text: 'a'.repeat(linkedinLimits.entry + 1),
    role: 'r-queue',
    reason: '2,000 characters',
  },
  { section: 'entry', text: 'Used Rust.', role: 'r-queue', reason: 'Rust' },
  { section: 'entry', text: fact, role: 'missing', reason: 'Choose a section' },
  {
    section: 'headline',
    text: 'Platform Engineer\nAt Quillfeather',
    role: undefined,
    reason: 'one line',
  },
])(
  'rejects invalid $section edits ($reason) and leaves the record intact',
  async ({ section, text, role, reason }) => {
    const model = fakeModel();
    model.answer(entry, summary);
    await withJobs(
      Effect.gen(function* () {
        yield* seed;
        yield* write;
        yield* runJobs;
        const before = yield* read;
        const result = yield* edit(section, text, role).pipe(Effect.result);
        expect(result).toMatchObject({
          _tag: 'Failure',
          failure: { reason: expect.stringContaining(reason) },
        });
        expect(yield* read).toEqual(before);
      }),
      model.layer,
    );
  },
);

test('the editor uses current public facts, clears refused metadata and refuses sources made private', async () => {
  const model = fakeModel();
  model.answer(entry, summary);
  await withJobs(
    Effect.gen(function* () {
      yield* seed;
      yield* write;
      yield* runJobs;
      const ready = yield* read;
      if (!ready) {
        throw new Error('Expected stored copy.');
      }
      yield* saveLinkedIn(yield* Database, {
        ...ready,
        entries: ready.entries.map((line) => ({
          ...line,
          refused: { text: fact, reason: 'Try again' },
        })),
      });
      yield* edit('headline', 'Platform Engineer at Quillfeather');
      yield* edit('about', `${pitch}\n${fact}`);
      yield* addFact('guide', 'queue', 'Wrote the queue runbook.');
      yield* edit('entry', '  Wrote the queue runbook.  ', 'r-queue');
      expect(yield* read).toMatchObject({
        headline: 'Platform Engineer at Quillfeather',
        about: `${pitch}\n${fact}`,
      });
      expect((yield* read)?.entries).toEqual([
        {
          roleId: 'r-queue',
          text: 'Wrote the queue runbook.',
          factIds: expect.arrayContaining(['f-queue', 'f-guide']),
        },
      ]);
      yield* mark('fact', 'f-guide');
      expect(yield* edit('entry', fact, 'r-queue').pipe(Effect.result)).toMatchObject({
        _tag: 'Failure',
        failure: { code: 'invalid-value' },
      });
    }),
    model.layer,
  );
});

test.each(['not-connected', 'empty-bank'] as const)(
  'fails cleanly with %s without sending prompts',
  async (problem) => {
    const model = fakeModel();
    const layer = problem === 'empty-bank' ? model.layer : ModelNotConnected;
    await withJobs(
      Effect.gen(function* () {
        if (problem === 'empty-bank') {
          yield* seed;
          yield* mark('fact', 'f-queue');
        }
        yield* write;
        yield* runJobs;
        expect(yield* read).toMatchObject({ state: 'failed', problem, headline: '', entries: [] });
        expect(model.requests).toHaveLength(0);
      }),
      layer,
    );
  },
);

test.each(['bank', 'profile', 'superseded'] as const)(
  'a %s change during generation prevents the earlier job from committing',
  async (change) => {
    const model = fakeModel();
    model.answer(entry, summary);
    const entered = await Effect.runPromise(Deferred.make<true>());
    const release = await Effect.runPromise(Deferred.make<true>());
    const paused = Layer.effect(
      Model,
      Model.pipe(
        Effect.map((service) => ({
          ...service,
          ask: (request) =>
            request.question.includes('first-person About')
              ? Deferred.succeed(entered, true).pipe(
                  Effect.andThen(Deferred.await(release)),
                  Effect.andThen(service.ask(request)),
                )
              : service.ask(request),
        })),
      ),
    ).pipe(Layer.provide(model.layer));
    await withJobs(
      Effect.scoped(
        Effect.gen(function* () {
          yield* seed;
          yield* write;
          const running = yield* Effect.forkScoped(runJobs);
          yield* Deferred.await(entered);
          const live = yield* Clock.Clock;
          const lateTime = () => live.currentTimeMillisUnsafe() + linkedinLimits.stoppedAfterMs + 1;
          const lateNanos = () => BigInt(lateTime()) * 1_000_000n;
          const afterExpiry: Clock.Clock = {
            currentTimeMillisUnsafe: lateTime,
            currentTimeMillis: Effect.sync(lateTime),
            currentTimeNanosUnsafe: lateNanos,
            currentTimeNanos: Effect.sync(lateNanos),
            monotonicTimeNanosUnsafe: () => live.monotonicTimeNanosUnsafe(),
            monotonicTimeNanos: live.monotonicTimeNanos,
            sleep: (duration) => live.sleep(duration),
          };
          if (change === 'bank') {
            yield* mark('fact', 'f-queue');
          } else if (change === 'profile') {
            yield* act(editProfileServer, { pitch: 'I write tools.' });
          } else {
            yield* write.pipe(Effect.provideService(Clock.Clock, afterExpiry));
          }
          yield* Deferred.succeed(release, true);
          yield* Fiber.join(running);
          if (change === 'superseded') {
            expect(yield* read).toMatchObject({ state: 'writing', headline: '' });
            model.answer(entry, summary);
            yield* runJobs.pipe(Effect.provideService(Clock.Clock, afterExpiry));
            expect(yield* read).toMatchObject({ state: 'ready', headline });
          } else {
            expect(yield* read).toMatchObject({
              state: 'failed',
              problem: 'unreadable',
              headline: '',
            });
          }
        }),
      ),
      paused,
    );
  },
);
