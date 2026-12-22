import * as FitChecks from '@repo/jobs/contract/fit-checks';
import * as Jobs from '@repo/jobs/contract/jobs';
import * as PromptRules from '@repo/jobs/contract/prompt-rules';
import { Schema } from 'effect';

/**
 * The shape of a fit rating's answer: the JSON schema that the model API
 * holds the model to, and the decoder that checks the answer again. A gap
 * may come as plain text, as older answers do. `service/fit.ts` checks what
 * the answer says against the bank.
 */

/** The JSON schema of the answer. The API holds the model to it. */
export const fitAnswerSchema = {
  type: 'object',
  additionalProperties: false,
  required: [
    'score',
    'recommendation',
    'summary',
    'roleProblem',
    'strengths',
    'gaps',
    'qualifications',
    'duties',
    'skills',
    'technologies',
    'promptAlerts',
  ],
  properties: {
    score: { type: 'integer', enum: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
    recommendation: { type: 'string', enum: [...Jobs.recommendations] },
    summary: { type: 'string' },
    roleProblem: { type: 'string' },
    strengths: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['text', 'facts'],
        properties: {
          text: { type: 'string' },
          facts: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    gaps: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['text', 'kind'],
        properties: {
          text: { type: 'string' },
          kind: { type: 'string', enum: [...FitChecks.gapTypes] },
        },
      },
    },
    qualifications: {
      type: 'array',
      maxItems: FitChecks.fitCheckLimits.qualifications,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['text', 'kind', 'status', 'facts'],
        properties: {
          text: { type: 'string' },
          kind: { type: 'string', enum: [...FitChecks.qualificationKinds] },
          status: { type: 'string', enum: [...FitChecks.evidenceStatuses] },
          facts: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    duties: {
      type: 'array',
      maxItems: FitChecks.fitCheckLimits.duties,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['text', 'status', 'facts'],
        properties: {
          text: { type: 'string' },
          status: { type: 'string', enum: [...FitChecks.evidenceStatuses] },
          facts: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    skills: {
      type: 'array',
      maxItems: FitChecks.fitCheckLimits.skills,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'status', 'facts'],
        properties: {
          name: { type: 'string' },
          status: { type: 'string', enum: [...FitChecks.evidenceStatuses] },
          facts: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    technologies: {
      type: 'array',
      items: { type: 'string' },
      maxItems: Jobs.jobsLimits.fitTechnologies,
    },
    promptAlerts: {
      type: 'array',
      maxItems: PromptRules.promptAlertLimits.alerts,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['quote', 'reason', 'avoidTerms'],
        properties: {
          quote: { type: 'string' },
          reason: { type: 'string' },
          avoidTerms: { type: 'array', items: { type: 'string' } },
        },
      },
    },
  },
} as const;

const FitAnswer = Schema.Struct({
  score: Schema.Number,
  recommendation: Schema.Literals(Jobs.recommendations),
  summary: Schema.String,
  roleProblem: Schema.optionalKey(Schema.String),
  strengths: Schema.Array(
    Schema.Struct({ text: Schema.String, facts: Schema.Array(Schema.String) }),
  ),
  gaps: Schema.Array(
    Schema.Union([
      Schema.String,
      Schema.Struct({ text: Schema.String, kind: Schema.optionalKey(Schema.String) }),
    ]),
  ),
  qualifications: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        text: Schema.String,
        kind: Schema.Literals(FitChecks.qualificationKinds),
        status: Schema.Literals(FitChecks.evidenceStatuses),
        facts: Schema.Array(Schema.String),
      }),
    ),
  ),
  duties: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        text: Schema.String,
        status: Schema.Literals(FitChecks.evidenceStatuses),
        facts: Schema.Array(Schema.String),
      }),
    ),
  ),
  skills: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        name: Schema.String,
        status: Schema.Literals(FitChecks.evidenceStatuses),
        facts: Schema.Array(Schema.String),
      }),
    ),
  ),
  technologies: Schema.optionalKey(Schema.Array(Schema.String)),
  promptAlerts: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        quote: Schema.String,
        reason: Schema.String,
        avoidTerms: Schema.Array(Schema.String),
      }),
    ),
  ),
});
export type FitAnswer = typeof FitAnswer.Type;

/** The answer of the model, checked again against its shape. */
export const decodeFitAnswer = Schema.decodeUnknownOption(FitAnswer);
