import type {
  DecisionAnswer,
  DecisionQuestion,
  DecisionResult,
} from '@repo/model/service/decision-model';
import { Schema } from 'effect';

/** Laya checkpoint used in both scraping triage and single-job screening. */
export const layaModelName = 'multilingual';

const RawNoulAnswer = Schema.Struct({
  type: Schema.Literal('noul'),
  noul: Schema.Number,
  confidence: Schema.Number,
  answer_confidence: Schema.optional(Schema.Number),
});

const RawScoreAnswer = Schema.Struct({
  type: Schema.Literal('score'),
  score: Schema.Number,
  probabilities: Schema.Record(Schema.String, Schema.Number),
  confidence: Schema.Number,
  answer_confidence: Schema.optional(Schema.Number),
});

const RawChoiceAnswer = Schema.Struct({
  type: Schema.Literal('choice'),
  choice: Schema.String,
  probabilities: Schema.Record(Schema.String, Schema.Number),
  confidence: Schema.Number,
  answer_confidence: Schema.optional(Schema.Number),
});

const RawAnswer = Schema.Union([RawNoulAnswer, RawScoreAnswer, RawChoiceAnswer]);

const RawSingleResponse = Schema.Struct({
  model: Schema.optional(Schema.String),
  answers: Schema.Record(Schema.String, RawAnswer),
  usage: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        input_tokens: Schema.optional(Schema.Number),
        output_tokens: Schema.optional(Schema.Number),
      }),
    ),
  ),
});

const RawBatchResponse = Schema.Struct({
  results: Schema.Array(RawSingleResponse),
});

export const decodeSingle = Schema.decodeUnknownEffect(RawSingleResponse);
export const decodeBatch = Schema.decodeUnknownEffect(RawBatchResponse);

function validProbabilities(record: Readonly<globalThis.Record<string, number>>): boolean {
  const values = Object.values(record);
  return (
    values.length > 0 &&
    values.every((value) => Number.isFinite(value) && value >= 0 && value <= 1) &&
    values.some((value) => value > 0)
  );
}

const isChoiceLabel = (
  criteria: Readonly<globalThis.Record<string, string>> | ReadonlyArray<string>,
  choice: string,
): boolean =>
  globalThis.Array.isArray(criteria) ? criteria.includes(choice) : Object.hasOwn(criteria, choice);

function validChoiceProbabilities(
  criteria: Readonly<globalThis.Record<string, string>> | ReadonlyArray<string>,
  record: Readonly<globalThis.Record<string, number>>,
  choice: string,
): boolean {
  const entries = Object.entries(record);
  return (
    entries.length > 0 &&
    Object.hasOwn(record, choice) &&
    entries.every(
      ([label, value]) =>
        isChoiceLabel(criteria, label) && Number.isFinite(value) && value >= 0 && value <= 1,
    ) &&
    entries.some(([, value]) => value > 0)
  );
}

function normalizedAnswer(
  raw: typeof RawAnswer.Type,
  question: DecisionQuestion,
): DecisionAnswer | null {
  const answerConfidence = raw.answer_confidence ?? raw.confidence;
  if (
    raw.type !== question.type ||
    !Number.isFinite(raw.confidence) ||
    !Number.isFinite(answerConfidence)
  ) {
    return null;
  }
  if (raw.type === 'noul') {
    return Number.isFinite(raw.noul)
      ? { type: 'noul', noul: raw.noul, confidence: raw.confidence, answerConfidence }
      : null;
  }
  if (question.type === 'score' && raw.type === 'score') {
    if (!Number.isFinite(raw.score) || !validProbabilities(raw.probabilities)) {
      return null;
    }
    const { answer_confidence: _ac, ...rest } = raw;
    return { ...rest, answerConfidence };
  }
  if (
    question.type === 'choice' &&
    raw.type === 'choice' &&
    validChoiceProbabilities(question.criteria, raw.probabilities, raw.choice)
  ) {
    const { answer_confidence: _ac, ...rest } = raw;
    return { ...rest, answerConfidence };
  }
  return null;
}

/** Validates raw Laya per-question JSON against requested choice/score/noul criteria. */
export function toDecisionResult(
  raw: typeof RawSingleResponse.Type,
  questions: Readonly<globalThis.Record<string, DecisionQuestion>>,
): DecisionResult | null {
  const answers: globalThis.Record<string, DecisionAnswer> = {};
  for (const [qid, question] of Object.entries(questions)) {
    const entry = Object.hasOwn(raw.answers, qid) ? raw.answers[qid] : undefined;
    const normalized = entry ? normalizedAnswer(entry, question) : null;
    if (!normalized) {
      return null;
    }
    answers[qid] = normalized;
  }
  const inputTokens = raw.usage?.input_tokens ?? 0;
  const outputTokens = raw.usage?.output_tokens ?? 0;
  return {
    model: raw.model ?? layaModelName,
    answers,
    usage: {
      inputTokens: Number.isFinite(inputTokens) ? inputTokens : 0,
      outputTokens: Number.isFinite(outputTokens) ? outputTokens : 0,
    },
  };
}
