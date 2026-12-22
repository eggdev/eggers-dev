import { expect, test } from 'bun:test';

import { addRoleServer } from '@repo/bank/commands/add-role.server';
import * as Linkedin from '@repo/jobs/contract/linkedin';
import * as WriteLinkedin from '@repo/jobs/jobs/write-linkedin';
import * as Linkedin2 from '@repo/jobs/testing/linkedin';
import * as Model2 from '@repo/model/service/model';
import * as Model3 from '@repo/model/testing/model';
import { editProfileServer } from '@repo/profile/commands/edit-profile.server';
import * as JobRunnerServer from '@repo/sync/runtime/job-runner.server';
import { Clock, Deferred, Effect, Fiber, Layer } from 'effect';

const runJobs = JobRunnerServer.runDueJobs([WriteLinkedin.writeLinkedIn]);

test('the command queues only one write, the job publishes grounded copy, and a failed rewrite keeps the last good version', async () => {
  const model = Model3.fakeModel();
  model.answer(Linkedin2.entry, Linkedin2.summary, { problem: 'busy' });
  await Effect.runPromise(
    Effect.gen(function* () {
      yield* Linkedin2.seed;
      yield* Linkedin2.write;
      const writing = yield* Linkedin2.read;
      expect(writing).toMatchObject({
        state: 'writing',
        headline: '',
        entries: [],
        bankVersion: '',
      });
      yield* Linkedin2.write;
      expect(yield* Linkedin2.read).toEqual(writing);
      // The bank's scheduled detection job is in the same outbox but isn't due yet.
      expect(yield* runJobs).toBe(1);
      const ready = yield* Linkedin2.read;
      expect(ready).toMatchObject({
        state: 'ready',
        problem: '',
        headline: Linkedin2.headline,
        about: Linkedin2.copy.about,
        entries: [{ roleId: 'r-queue', factIds: ['f-queue'], text: Linkedin2.copy.text }],
      });
      expect(ready?.bankVersion).toBeTruthy();
      yield* Linkedin2.write;
      expect(yield* Linkedin2.read).toMatchObject({
        ...ready,
        state: 'writing',
        updatedAt: expect.any(Date),
      });
      yield* runJobs;
      expect(yield* Linkedin2.read).toMatchObject({
        ...ready,
        state: 'failed',
        problem: 'busy',
        updatedAt: expect.any(Date),
      });
    }).pipe(Effect.provide(Linkedin2.linkedInTest(model.layer))),
  );
  expect(model.requests).toHaveLength(3);
});

test.each([
  {
    section: 'headline',
    text: 'h'.repeat(Linkedin.linkedinLimits.headline + 1),
    role: undefined,
    reason: '220 characters',
  },
  {
    section: 'about',
    text: 'a'.repeat(Linkedin.linkedinLimits.about + 1),
    role: undefined,
    reason: 'not valid',
  },
  {
    section: 'entry',
    text: 'a'.repeat(Linkedin.linkedinLimits.entry + 1),
    role: 'r-queue',
    reason: '2,000 characters',
  },
  { section: 'entry', text: 'Used Rust.', role: 'r-queue', reason: 'Rust' },
  { section: 'entry', text: Linkedin2.fact, role: 'missing', reason: 'Choose a section' },
  {
    section: 'headline',
    text: 'Platform Engineer\nAt Quillfeather',
    role: undefined,
    reason: 'one line',
  },
])(
  'rejects invalid $section edits ($reason) and leaves the record intact',
  async ({ section, text, role, reason }) => {
    const model = Model3.fakeModel();
    model.answer(Linkedin2.entry, Linkedin2.summary);
    await Effect.runPromise(
      Effect.gen(function* () {
        yield* Linkedin2.seed;
        yield* Linkedin2.write;
        yield* runJobs;
        const before = yield* Linkedin2.read;
        const result = yield* Linkedin2.edit(section, text, role).pipe(Effect.result);
        expect(result).toMatchObject({
          _tag: 'Failure',
          failure: { reason: expect.stringContaining(reason) },
        });
        expect(yield* Linkedin2.read).toEqual(before);
      }).pipe(Effect.provide(Linkedin2.linkedInTest(model.layer))),
    );
  },
);

test('the editor uses current public facts and refuses sources made private', async () => {
  const model = Model3.fakeModel();
  model.answer(Linkedin2.entry, Linkedin2.summary);
  await Effect.runPromise(
    Effect.gen(function* () {
      yield* Linkedin2.seed;
      yield* Linkedin2.write;
      yield* runJobs;
      yield* Linkedin2.edit('headline', 'Platform Engineer at Quillfeather');
      yield* Linkedin2.edit('about', `${Linkedin2.pitch}\n${Linkedin2.fact}`);
      yield* Linkedin2.addFact('guide', 'queue', 'Wrote the queue runbook.');
      yield* Linkedin2.edit('entry', '  Wrote the queue runbook.  ', 'r-queue');
      expect(yield* Linkedin2.read).toMatchObject({
        headline: 'Platform Engineer at Quillfeather',
        about: `${Linkedin2.pitch}\n${Linkedin2.fact}`,
      });
      expect((yield* Linkedin2.read)?.entries).toEqual([
        {
          roleId: 'r-queue',
          text: 'Wrote the queue runbook.',
          factIds: expect.arrayContaining(['f-queue', 'f-guide']),
        },
      ]);
      yield* Linkedin2.mark('fact', 'f-guide');
      expect(
        yield* Linkedin2.edit('entry', Linkedin2.fact, 'r-queue').pipe(Effect.result),
      ).toMatchObject({
        _tag: 'Failure',
        failure: { code: 'invalid-value' },
      });
    }).pipe(Effect.provide(Linkedin2.linkedInTest(model.layer))),
  );
});

test.each([
  { bank: 'empty', problem: 'not-connected' },
  { bank: 'private-only', problem: 'empty-bank' },
  { bank: 'omit-only', problem: 'empty-bank' },
] as const)(
  'fails with $problem for the $bank bank without sending prompts',
  async ({ bank, problem }) => {
    const model = Model3.fakeModel();
    const layer = problem === 'empty-bank' ? model.layer : Model3.ModelNotConnected;
    await Effect.runPromise(
      Effect.gen(function* () {
        if (bank === 'private-only') {
          yield* Linkedin2.seed;
          yield* Linkedin2.mark('fact', 'f-queue');
        } else if (bank === 'omit-only') {
          yield* Linkedin2.act(addRoleServer, {
            id: 'r-omit',
            employer: 'Quillfeather',
            resumeRole: 'omit',
          });
          yield* Linkedin2.project('queue', 'r-omit');
          yield* Linkedin2.addFact('queue', 'queue', Linkedin2.fact);
        }
        yield* Linkedin2.write;
        yield* runJobs;
        expect(yield* Linkedin2.read).toMatchObject({
          state: 'failed',
          problem,
          headline: '',
          entries: [],
        });
        expect(model.requests).toHaveLength(0);
      }).pipe(Effect.provide(Linkedin2.linkedInTest(layer))),
    );
  },
);

test('public facts from projects outside roles can support a summary', async () => {
  const model = Model3.fakeModel();
  model.answer({
    json: {
      headline: 'Payment tools',
      about: `I build payment tools.\n${Linkedin2.fact}\nI work on payment delays.`,
    },
  });
  await Effect.runPromise(
    Effect.gen(function* () {
      yield* Linkedin2.project('queue', '', 'Payment tools');
      yield* Linkedin2.addFact('queue', 'queue', Linkedin2.fact);
      yield* Linkedin2.write;
      yield* runJobs;
      expect(yield* Linkedin2.read).toMatchObject({
        state: 'ready',
        headline: 'Payment tools',
        entries: [],
      });
    }).pipe(Effect.provide(Linkedin2.linkedInTest(model.layer))),
  );
  expect(model.requests).toHaveLength(1);
});

test.each(['bank', 'profile', 'superseded'] as const)(
  'a %s change during generation prevents the earlier job from committing',
  async (change) => {
    const model = Model3.fakeModel();
    model.answer(Linkedin2.entry, Linkedin2.summary);
    const entered = await Effect.runPromise(Deferred.make<true>());
    const release = await Effect.runPromise(Deferred.make<true>());
    const paused = Layer.effect(
      Model2.Model,
      Model2.Model.pipe(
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
          yield* Linkedin2.seed;
          yield* Linkedin2.write;
          const running = yield* Effect.forkScoped(runJobs);
          yield* Deferred.await(entered);
          const live = yield* Clock.Clock;
          const lateTime = () =>
            live.currentTimeMillisUnsafe() + Linkedin.linkedinLimits.stoppedAfterMs + 1;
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
            yield* Linkedin2.mark('fact', 'f-queue');
          } else if (change === 'profile') {
            yield* Linkedin2.act(editProfileServer, { pitch: 'I write tools.' });
          } else {
            yield* Linkedin2.write.pipe(Effect.provideService(Clock.Clock, afterExpiry));
          }
          yield* Deferred.succeed(release, true);
          yield* Fiber.join(running);
          if (change === 'superseded') {
            expect(yield* Linkedin2.read).toMatchObject({ state: 'writing', headline: '' });
            model.answer(Linkedin2.entry, Linkedin2.summary);
            yield* runJobs.pipe(Effect.provideService(Clock.Clock, afterExpiry));
            expect(yield* Linkedin2.read).toMatchObject({
              state: 'ready',
              headline: Linkedin2.headline,
            });
          } else {
            expect(yield* Linkedin2.read).toMatchObject({
              state: 'failed',
              problem: 'unreadable',
              headline: '',
            });
          }
        }),
      ).pipe(Effect.provide(Linkedin2.linkedInTest(paused))),
    );
  },
);
