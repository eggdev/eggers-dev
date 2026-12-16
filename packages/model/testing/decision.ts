import { DecisionModel } from '@repo/model/service/decision-model';
import type {
  DecisionAnswer,
  DecisionBatchRequest,
  DecisionQuestion,
  DecisionRequest,
  DecisionResult,
  DecisionState,
} from '@repo/model/service/decision-model';
import { DecisionFailed } from '@repo/model/types/decision-failed';
import type { DecisionProblem } from '@repo/model/types/decision-failed';
import { Effect, Layer } from 'effect';

export type DecisionEvaluator = (
  state: DecisionState,
  questions: Readonly<Record<string, DecisionQuestion>>,
) => Readonly<Record<string, DecisionAnswer>> | DecisionProblem;

export type FakeDecisionModel = {
  readonly calls: Array<DecisionRequest>;
  readonly batches: Array<DecisionBatchRequest>;
  readonly layer: Layer.Layer<DecisionModel>;
};

function defaultAnswerFor(question: DecisionQuestion): DecisionAnswer {
  switch (question.type) {
    case 'noul': {
      return { type: 'noul', noul: 0.9, confidence: 0.9, answerConfidence: 0.9 };
    }
    case 'score': {
      const top = Math.max(0, question.criteria.length - 1);
      return {
        type: 'score',
        score: top * 0.85,
        probabilities: { [String(top)]: 0.85 },
        confidence: 0.85,
        answerConfidence: 0.85,
      };
    }
    case 'choice': {
      const keys = Array.isArray(question.criteria)
        ? question.criteria
        : Object.keys(question.criteria);
      const first = keys[0] ?? '';
      return {
        type: 'choice',
        choice: first,
        probabilities: { [first]: 0.9 },
        confidence: 0.9,
        answerConfidence: 0.9,
      };
    }
  }
}

function stateBytes(state: DecisionState): number {
  return typeof state === 'string' ? state.length : JSON.stringify(state).length;
}

function defaultEvaluate(
  _state: DecisionState,
  questions: Readonly<Record<string, DecisionQuestion>>,
): Readonly<Record<string, DecisionAnswer>> {
  return Object.fromEntries(
    Object.entries(questions).map(([qid, question]) => [qid, defaultAnswerFor(question)]),
  );
}

/**
 * Connected fake `DecisionModel` for deterministic unit and workflow tests.
 * Pass a custom evaluator to return specific probabilities/scores or a `DecisionProblem`.
 */
export function fakeDecisionModel(
  evaluate: DecisionEvaluator = defaultEvaluate,
): FakeDecisionModel {
  const calls: Array<DecisionRequest> = [];
  const batches: Array<DecisionBatchRequest> = [];

  const runOne = (
    state: DecisionState,
    questions: Readonly<Record<string, DecisionQuestion>>,
  ): Effect.Effect<DecisionResult, DecisionFailed> =>
    Effect.suspend(() => {
      const outcome = evaluate(state, questions);
      if (typeof outcome === 'string') {
        return Effect.fail(
          new DecisionFailed({ problem: outcome, detail: 'Scripted decision failure.' }),
        );
      }
      return Effect.succeed({
        model: 'multilingual',
        answers: outcome,
        usage: { inputTokens: Math.ceil(stateBytes(state) / 4), outputTokens: 0 },
      });
    });

  return {
    calls,
    batches,
    layer: Layer.succeed(DecisionModel)({
      connected: true,
      decide: (request) =>
        Effect.suspend(() => {
          calls.push(request);
          return runOne(request.state, request.questions);
        }),
      decideBatch: (request) =>
        Effect.suspend(() => {
          batches.push(request);
          return Effect.all(request.states.map((state) => runOne(state, request.questions)));
        }),
    }),
  };
}

/** Disconnected `DecisionModel` Layer. Calls fail with `not-connected`. */
export const DecisionModelNotConnected = Layer.succeed(DecisionModel)({
  connected: false,
  decide: () =>
    Effect.fail(
      new DecisionFailed({ problem: 'not-connected', detail: 'No decision model in test.' }),
    ),
  decideBatch: () =>
    Effect.fail(
      new DecisionFailed({ problem: 'not-connected', detail: 'No decision model in test.' }),
    ),
});
