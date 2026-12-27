import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import * as JobAlerts from '@repo/jobs/jobs/job-alerts';
import * as Jobs from '@repo/jobs/repo/jobs';
import * as Discovery from '@repo/jobs/testing/discovery';
import * as Model2 from '@repo/model/service/model';
import * as Model3 from '@repo/model/testing/model';
import { Effect, Layer } from 'effect';
import type { Clock } from 'effect';

/** Seeds one minimal project + Go queue fact for prompt-guard round tests. */
export function seedPromptGuardBank(
  suffix: string,
  factText = 'Built a Go queue worker across services.',
) {
  return Effect.gen(function* () {
    yield* Discovery.act(addProjectServer, {
      id: `p-${suffix}`,
      roleId: '',
      name: 'Queue router',
      at: Discovery.nextAt(),
    });
    yield* Discovery.act(addFactServer, {
      id: `f-${suffix}`,
      projectId: `p-${suffix}`,
      text: factText,
      at: Discovery.nextAt(),
    });
  });
}

/** Builds a clean typed JobRow for prompt-guard round tests. */
export function basePromptGuardJob(
  id: string,
  now: Date,
  overrides: Partial<Parameters<typeof Jobs.saveJob>[1]> = {},
): Parameters<typeof Jobs.saveJob>[1] {
  return {
    ...Jobs.unappliedJob,
    id,
    organizationId: Discovery.org,
    company: 'Ottermile',
    title: 'Platform Engineer',
    place: 'Remote',
    posting: 'Build distributed queues in Go.',
    url: '',
    source: 'typed',
    postingKey: '',
    companyId: '',
    stage: 'Found',
    listed: true,
    readState: 'done',
    readProblem: '',
    foundAt: now,
    updatedAt: now,
    ...overrides,
  };
}

/** Builds a minimal rated-fit JSON answer for prompt-guard round tests. */
export function fitJson(score: number, summary: string) {
  return {
    json: {
      score,
      recommendation: 'Apply' as const,
      summary,
      strengths: [],
      qualifications: [],
      duties: [],
      gaps: [],
      skills: [],
      technologies: [],
      promptAlerts: [],
    },
  };
}

/** Wraps a fake Model with a one-shot async intercept hook before `ask()`. */
export function modelWithHook() {
  let interceptAction: (() => Promise<void>) | null = null;
  const baseModel = Model3.fakeModel();
  const modelLayer = Layer.effect(
    Model2.Model,
    Effect.gen(function* () {
      const inner = yield* Model2.Model;
      return {
        ...inner,
        ask: (req) =>
          Effect.promise(async () => {
            if (interceptAction) {
              const fn = interceptAction;
              interceptAction = null;
              await fn();
            }
          }).pipe(Effect.andThen(() => inner.ask(req))),
      };
    }),
  ).pipe(Layer.provide(baseModel.layer));
  return {
    baseModel,
    modelLayer,
    setHook: (fn: () => Promise<void>) => {
      interceptAction = fn;
    },
  };
}

/** Returns a Clock shifted past `JobAlerts.ratingStoppedAfter` to trigger stale-rating expiry. */
export function clockAfterExpiry(live: Clock.Clock): Clock.Clock {
  const late = () => live.currentTimeMillisUnsafe() + JobAlerts.ratingStoppedAfter + 1;
  const lateNanos = () => BigInt(late()) * 1_000_000n;
  return {
    currentTimeMillisUnsafe: late,
    currentTimeMillis: Effect.sync(late),
    currentTimeNanosUnsafe: lateNanos,
    currentTimeNanos: Effect.sync(lateNanos),
    monotonicTimeNanosUnsafe: () => live.monotonicTimeNanosUnsafe(),
    monotonicTimeNanos: live.monotonicTimeNanos,
    sleep: (duration) => live.sleep(duration),
  };
}
