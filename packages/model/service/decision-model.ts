import type { DecisionFailed } from '@repo/model/types/decision-failed';
import type { Effect } from 'effect';
import { Context } from 'effect';

/** A binary yes/no decision question using Laya's `noul` question schema. */
type NoulDecisionQuestion = {
  readonly type: 'noul';
  readonly instructions: string;
  readonly criteria?: { readonly true?: string; readonly false?: string };
};

/** An ordinal rubric decision question using Laya's `score` question schema. */
type ScoreDecisionQuestion = {
  readonly type: 'score';
  readonly instructions: string;
  readonly criteria: ReadonlyArray<string>;
};

/** A single-label categorical question using Laya's `choice` question schema. */
type ChoiceDecisionQuestion = {
  readonly type: 'choice';
  readonly instructions: string;
  readonly criteria: Readonly<globalThis.Record<string, string>> | ReadonlyArray<string>;
};

export type DecisionQuestion =
  | NoulDecisionQuestion
  | ScoreDecisionQuestion
  | ChoiceDecisionQuestion;

type DecisionNoulAnswer = {
  readonly type: 'noul';
  readonly noul: number;
  readonly confidence: number;
  readonly answerConfidence: number;
};

type DecisionScoreAnswer = {
  readonly type: 'score';
  readonly score: number;
  readonly probabilities: Readonly<globalThis.Record<string, number>>;
  readonly confidence: number;
  readonly answerConfidence: number;
};

type DecisionChoiceAnswer = {
  readonly type: 'choice';
  readonly choice: string;
  readonly probabilities: Readonly<globalThis.Record<string, number>>;
  readonly confidence: number;
  readonly answerConfidence: number;
};

export type DecisionAnswer = DecisionNoulAnswer | DecisionScoreAnswer | DecisionChoiceAnswer;

type DecisionUsage = {
  readonly inputTokens: number;
  readonly outputTokens: number;
};

export type DecisionResult = {
  readonly model: string;
  readonly answers: Readonly<globalThis.Record<string, DecisionAnswer>>;
  readonly usage: DecisionUsage;
};

export type DecisionState = string | Readonly<globalThis.Record<string, string>>;

export type DecisionRequest = {
  readonly state: DecisionState;
  readonly questions: Readonly<globalThis.Record<string, DecisionQuestion>>;
  readonly maxLen?: number;
};

export type DecisionBatchRequest = {
  readonly states: ReadonlyArray<DecisionState>;
  readonly questions: Readonly<globalThis.Record<string, DecisionQuestion>>;
  readonly maxLen?: number;
};

/**
 * Rapid non-autoregressive decision model on the server only.
 * `connected` is false when `DECISION_PROVIDER` is `off` or no transport is
 * present; calls then fail with `not-connected` and reach no endpoint.
 */
export class DecisionModel extends Context.Service<
  DecisionModel,
  {
    readonly connected: boolean;
    readonly decide: (request: DecisionRequest) => Effect.Effect<DecisionResult, DecisionFailed>;
    readonly decideBatch: (
      request: DecisionBatchRequest,
    ) => Effect.Effect<ReadonlyArray<DecisionResult>, DecisionFailed>;
  }
>()('model/DecisionModel') {}
