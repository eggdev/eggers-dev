import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { addJobServer } from '@repo/jobs/commands/add-job.server';
import type * as Clocks from '@repo/jobs/testing/clocks';
import * as Discovery from '@repo/jobs/testing/discovery';
import { DecisionModel } from '@repo/model/service/decision-model';
import type { DecisionAnswer, DecisionState } from '@repo/model/service/decision-model';
import * as Decision from '@repo/model/testing/decision';
import { Effect, Layer } from 'effect';

/** Builds a Laya `job_family` decision answer stub. */
export function choice(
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

const defaultProfileProbs: Readonly<globalThis.Record<string, number>> = {
  software_engineering: 0.95,
  data_ml_ai: 0.05,
};

/** Builds a Laya decision evaluator with standard profile/string handling and optional title logic. */
export function makeLayaEvaluator(
  onTitle?: (title: string) => Readonly<globalThis.Record<string, DecisionAnswer>>,
  profileProbs: Readonly<globalThis.Record<string, number>> = defaultProfileProbs,
) {
  return (state: DecisionState) => {
    if (typeof state === 'string') {
      return choice('other', { other: 0.9 });
    }
    if ('target_titles' in state || 'roles' in state || 'headline' in state) {
      return choice('software_engineering', profileProbs);
    }
    const title = (state['title'] ?? '').toLowerCase();
    if (onTitle) {
      return onTitle(title);
    }
    if (title.includes('assistant') || title.includes('receptionist')) {
      return choice('admin_support_operations', {
        admin_support_operations: 0.96,
        software_engineering: 0.01,
      });
    }
    if (title.includes('sales')) {
      return choice('sales_account_exec', { sales_account_exec: 0.95, software_engineering: 0.02 });
    }
    return choice('software_engineering', { software_engineering: 0.91, data_ml_ai: 0.05 });
  };
}

/** Standard SWE vs Assistant/Sales Laya decision evaluator for triage tests. */
export const layaEvaluator = makeLayaEvaluator();

/** Wraps `layaEvaluator` so every `decideBatch` call advances a manual clock by `stepMs`. */
export function slowDecisionLayer(
  clock: ReturnType<typeof Clocks.makeManualClock>,
  stepMs = 30_000,
) {
  let batchCalls = 0;
  const base = Decision.fakeDecisionModel(layaEvaluator);
  const layer = Layer.effect(
    DecisionModel,
    Effect.gen(function* () {
      const inner = yield* DecisionModel;
      return {
        ...inner,
        decideBatch: (request) =>
          Effect.gen(function* () {
            batchCalls += 1;
            clock.advance(stepMs);
            return yield* inner.decideBatch(request);
          }),
      };
    }),
  ).pipe(Layer.provide(base.layer));
  return { layer, calls: () => batchCalls };
}

/** Seeds the Quillfeather Systems bank (role `r1`, project `p1`, facts `f-backlog` & `f-guide`). */
export const seedFitBank = Effect.gen(function* () {
  yield* Discovery.actAt(addRoleServer, {
    id: 'r1',
    employer: 'Quillfeather Systems',
    title: 'Platform Engineer',
    start: '2021-01',
  });
  yield* Discovery.actAt(addProjectServer, { id: 'p1', roleId: 'r1', name: 'Payments queue' });
  yield* Discovery.actAt(addFactServer, {
    id: 'f-backlog',
    projectId: 'p1',
    text: 'Cut the queue backlog by 40 percent in one quarter.',
  });
  yield* Discovery.actAt(addFactServer, {
    id: 'f-guide',
    projectId: 'p1',
    text: 'Wrote the on-call guide that new engineers use.',
  });
});

/** Adds a typed Brindlewood Maps Platform Engineer job for fit-check/duties tests. */
export const addTypedFitJob = (id: string, posting: string) =>
  Discovery.actAt(addJobServer, {
    id,
    url: '',
    read: false,
    company: 'Brindlewood Maps',
    title: 'Platform Engineer',
    place: 'Oslo',
    posting,
  });

/** Standard passing model rating answer matching `seedFitBank`. */
export const goodFitAnswer = {
  json: {
    score: 7,
    recommendation: 'Apply',
    summary: 'Your queue work fits most of the posting.',
    strengths: [{ text: 'Has cut a queue backlog by 40 percent', facts: ['F1'] }],
    gaps: ['The posting asks for Go. The bank names no Go work.'],
  },
};
