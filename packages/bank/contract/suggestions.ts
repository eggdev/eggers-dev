import * as Limits from '@repo/bank/contract/limits';
import * as ContractCommand from '@repo/sync/contract/command';
import * as EngineGroups from '@repo/sync/contract/engine-groups';
import * as ContractFields from '@repo/sync/contract/fields';
import { job } from '@repo/sync/contract/job';
import * as ContractRecord from '@repo/sync/contract/record';
import type { RowOf } from '@repo/sync/contract/record';

/*
 * The writing coach's suggestions of stronger wording: the record, its three
 * commands and the job that asks the model. `bankContract` in `bank.ts`
 * lists them. See docs/contributing/architecture/writing-coach.md.
 */

/** The four parts of a project, called CARL, in their order. */
export const carlParts = ['context', 'action', 'result', 'learning'] as const;
export type CarlPart = (typeof carlParts)[number];

/** The text that a suggestion of wording rewrites: one CARL part of a project, or the text of a fact. */
export const suggestionParts = [...carlParts, 'fact'] as const;
export type SuggestionPart = (typeof suggestionParts)[number];

/** Why the studio shows no suggestion. See `suggestionProblem` in `coach.ts` for each sentence. */
export const suggestionProblems = [
  '',
  'not-connected',
  'ungrounded',
  'unchanged',
  'unreadable',
] as const;
export type SuggestionProblem = (typeof suggestionProblems)[number];

/** The longest text of a suggestion: the longest CARL part. */
const suggestionText = ContractFields.text({ max: Limits.bankLimits.part });

/**
 * A suggestion of stronger wording for one CARL part of a project or for
 * one fact. Its ID is `suggestionIdOf(part, recordId)`, so a text holds one
 * suggestion at a time. Only the server writes it: the outbox asks the
 * model, and stores the text only when it passes the grounding check of
 * `grounding.ts`. `original` is the text the model read; once the owner's
 * text differs, the suggestion is stale and the studio leaves it out. A
 * suggestion is the owner's alone: no public read takes it.
 */
export const suggestionRecord = ContractRecord.record('WordingSuggestion', {
  fields: {
    id: 'string',
    projectId: 'string',
    recordId: 'string',
    part: ContractFields.oneOf(...suggestionParts),
    state: ContractFields.oneOf('writing', 'ready', 'failed'),
    problem: ContractFields.oneOf(...suggestionProblems),
    original: suggestionText,
    text: suggestionText,
    updatedAt: 'string',
  },
  groups: [EngineGroups.organizationGroup.ofScope],
});
export type WordingSuggestion = RowOf<typeof suggestionRecord>;

/** The ID of the suggestion of one text: `<part>:<recordId>`, where the record is a project or a fact. */
export const suggestionIdOf = (part: SuggestionPart, recordId: string) => `${part}:${recordId}`;

/**
 * Asks the server for stronger wording of one CARL part of a project, with
 * `recordId` the project, or of one fact, with `recordId` the fact. It
 * waits for the server, which marks the suggestion as writing and asks the
 * model after the commit. The model call never runs inside the command.
 * The server refuses an empty text.
 */
export const suggestWording = ContractCommand.command('bank/suggest-wording', {
  input: { part: ContractFields.oneOf(...suggestionParts), recordId: 'string', at: 'now' },
  waits: 'server',
  access: 'organization',
  refuses: ['invalid-value'],
});

/**
 * Accepts a suggestion: the text, as the owner may have edited it, replaces
 * the part or the fact it was for, and the suggestion goes. The accepted
 * text is the owner's own writing from then on.
 */
export const acceptSuggestion = ContractCommand.command('bank/accept-suggestion', {
  input: { id: 'string', text: suggestionText, at: 'now' },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Dismisses a suggestion. The text it was for stays as it is. */
export const dismissSuggestion = ContractCommand.command('bank/dismiss-suggestion', {
  input: { id: 'string' },
  waits: 'local',
  access: 'organization',
  refuses: [],
});

/** Asks the model for stronger wording of the text of one suggestion, and checks it against the project. */
export const suggestWordingJob = job('bank/suggest-wording', {
  payload: { id: 'string' },
});
