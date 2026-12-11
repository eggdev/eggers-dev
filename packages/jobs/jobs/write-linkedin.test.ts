import { expect, test } from 'bun:test';

import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { linkedinLimits } from '@repo/jobs/contract/linkedin';
import { writeLinkedIn } from '@repo/jobs/jobs/write-linkedin';
import {
  act,
  addFact,
  copy,
  edit,
  entry,
  fact,
  headline,
  mark,
  pitch,
  project,
  read,
  linkedInTest,
  seed,
  summary,
  write,
} from '@repo/jobs/testing/linkedin';
import { Model } from '@repo/model/service/model';
import { fakeModel, ModelNotConnected } from '@repo/model/testing/model';
import { editProfileServer } from '@repo/profile/commands/edit-profile.server';
import { runDueJobs } from '@repo/sync/runtime/job-runner.server';
import { Clock, Deferred, Effect, Fiber, Layer } from 'effect';

const runJobs = runDueJobs([writeLinkedIn]);

test('the command queues only one write, the job publishes grounded copy, and a failed rewrite keeps the last good version', async () => {
  const model = fakeModel();
  model.answer(entry, summary, { problem: 'busy' });
  await Effect.runPromise(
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
    }).pipe(Effect.provide(linkedInTest(model.layer))),
  );
  expect(model.requests).toHaveLength(3);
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
    await Effect.runPromise(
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
      }).pipe(Effect.provide(linkedInTest(model.layer))),
    );
  },
);

test('the editor uses current public facts and refuses sources made private', async () => {
  const model = fakeModel();
  model.answer(entry, summary);
  await Effect.runPromise(
    Effect.gen(function* () {
      yield* seed;
      yield* write;
      yield* runJobs;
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
    }).pipe(Effect.provide(linkedInTest(model.layer))),
  );
});

test.each([
  { bank: 'empty', problem: 'not-connected' },
  { bank: 'private-only', problem: 'empty-bank' },
  { bank: 'omit-only', problem: 'empty-bank' },
] as const)(
  'fails with $problem for the $bank bank without sending prompts',
  async ({ bank, problem }) => {
    const model = fakeModel();
    const layer = problem === 'empty-bank' ? model.layer : ModelNotConnected;
    await Effect.runPromise(
      Effect.gen(function* () {
        if (bank === 'private-only') {
          yield* seed;
          yield* mark('fact', 'f-queue');
        } else if (bank === 'omit-only') {
          yield* act(addRoleServer, { id: 'r-omit', employer: 'Quillfeather', resumeRole: 'omit' });
          yield* project('queue', 'r-omit');
          yield* addFact('queue', 'queue', fact);
        }
        yield* write;
        yield* runJobs;
        expect(yield* read).toMatchObject({ state: 'failed', problem, headline: '', entries: [] });
        expect(model.requests).toHaveLength(0);
      }).pipe(Effect.provide(linkedInTest(layer))),
    );
  },
);

test('public facts from projects outside roles can support a summary', async () => {
  const model = fakeModel();
  model.answer({
    json: {
      headline: 'Payment tools',
      about: `I build payment tools.\n${fact}\nI work on payment delays.`,
    },
  });
  await Effect.runPromise(
    Effect.gen(function* () {
      yield* project('queue', '', 'Payment tools');
      yield* addFact('queue', 'queue', fact);
      yield* write;
      yield* runJobs;
      expect(yield* read).toMatchObject({ state: 'ready', headline: 'Payment tools', entries: [] });
    }).pipe(Effect.provide(linkedInTest(model.layer))),
  );
  expect(model.requests).toHaveLength(1);
});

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
    await Effect.runPromise(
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
      ).pipe(Effect.provide(linkedInTest(paused))),
    );
  },
);
