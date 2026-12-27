import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import * as StudioChatContract from '@repo/chat/contract/studio-chat';
import type {
  ChatCompanyStage,
  StudioAnswer,
  StudioProfileUpdates,
} from '@repo/chat/contract/studio-chat';
import * as RoutesServer from '@repo/chat/runtime/routes.server';
import * as StudioChat from '@repo/chat/service/studio-chat';
import { ChatTest } from '@repo/chat/testing/chat';
import * as Actor from '@repo/identity/testing/actor';
import type { Model } from '@repo/model/service/model';
import * as SyncDb from '@repo/sync/service/database';
import { Effect, Layer, Schema } from 'effect';
import { HttpServerRequest, HttpServerResponse } from 'effect/http';

/**
 * Shared test harness for Studio Home-chat server and grounding tests:
 * HTTP dispatch, SQLite bank seeding, Schema-decoded StudioAnswer responses,
 * and reusable prompt/reply builders.
 */

const defaultAt = '2026-12-31T00:00:00.000Z';
export const defaultFactText = 'Tracked latency and stage fit.';

const stageSchema = Schema.Literals(StudioChatContract.chatCompanyStages);
const prioritySchema = Schema.Literals(StudioChatContract.chatCareerPriorities);

const studioAnswerSchema = Schema.Struct({
  reply: Schema.String,
  add: Schema.Array(
    Schema.Struct({
      projectId: Schema.String,
      projectName: Schema.String,
      text: Schema.String,
    }),
  ),
  correct: Schema.Array(
    Schema.Struct({
      factId: Schema.String,
      projectName: Schema.String,
      before: Schema.String,
      text: Schema.String,
    }),
  ),
  job: Schema.NullOr(Schema.Struct({ title: Schema.String, company: Schema.String })),
  updates: Schema.optionalKey(
    Schema.Struct({
      howIWork: Schema.optionalKey(Schema.String),
      targetProblems: Schema.optionalKey(Schema.String),
      careerDirection: Schema.optionalKey(Schema.String),
      workPace: Schema.optionalKey(Schema.String),
      targetStages: Schema.optionalKey(Schema.Array(stageSchema)),
      priorities: Schema.optionalKey(Schema.Array(prioritySchema)),
    }),
  ),
});

const decodeStudioAnswer = Schema.decodeUnknownSync(studioAnswerSchema);

/** Posts a raw JSON payload to `/studio/chat` and returns `{ status, body }` without casting. */
export const postStudio = (body: unknown) =>
  RoutesServer.askStudioRoute
    .handle(
      HttpServerRequest.fromWeb(
        new Request('http://api.test/studio/chat', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
      ),
    )
    .pipe(
      Effect.map((response) => HttpServerResponse.toWeb(response)),
      Effect.flatMap((response) =>
        Effect.promise(async (): Promise<{ readonly status: number; readonly body: unknown }> => ({
          status: response.status,
          body: await response.json(),
        })),
      ),
    );

/** Posts to `/studio/chat` and decodes a 200 JSON body through the `StudioAnswer` schema. */
export const postStudioAnswer = (body: unknown) =>
  postStudio(body).pipe(
    Effect.map(({ status, body: raw }) => ({
      status,
      body: decodeStudioAnswer(raw) satisfies StudioAnswer,
    })),
  );

/** Runs a Studio chat Effect against a fresh SQLite test database and the given model layer. */
export const runChat = <A, E>(
  model: Layer.Layer<Model>,
  effect: Effect.Effect<A, E, Model | SyncDb.Database | Layer.Success<ReturnType<typeof ChatTest>>>,
) => Effect.runPromise(effect.pipe(Effect.provide(Layer.merge(ChatTest(), model))));

/** Seeds the standard one-role, one-project, one-fact bank into the test SQLite database. */
export const seedStudioBank = (factText = defaultFactText, at = defaultAt) =>
  Effect.gen(function* () {
    const ctx = { db: yield* SyncDb.Database, actor: Actor.testActor };
    yield* addRoleServer.run(
      { id: 'r1', employer: 'Quill', title: 'Engineer', start: '2022-01', at },
      ctx,
    );
    yield* addProjectServer.run({ id: 'p1', roleId: 'r1', name: 'Margin', at }, ctx);
    yield* addFactServer.run({ id: 'f1', projectId: 'p1', text: factText, at }, ctx);
  });

/** Builds the in-memory `StudioPrompt` matching `seedStudioBank`. */
export const unitPromptOf = (factText = defaultFactText, at = defaultAt) => {
  const meta = { private: false, createdAt: at, updatedAt: at };
  return StudioChat.studioPromptOf({
    roles: [
      {
        id: 'r1',
        kind: 'job',
        employer: 'Quill',
        title: 'Engineer',
        start: '2022-01',
        end: '',
        ...meta,
      },
    ],
    projects: [
      {
        id: 'p1',
        roleId: 'r1',
        name: 'Margin',
        context: '',
        action: '',
        result: '',
        learning: '',
        ...meta,
      },
    ],
    facts: [{ id: 'f1', projectId: 'p1', text: factText, ...meta }],
  });
};

export const mockReply = (claim: string, updates: globalThis.Record<string, unknown>) => ({
  json: {
    reply: 'Understood.',
    add: [{ project: 'P1', text: claim }],
    correct: [{ fact: 'F1', text: claim }],
    job: { title: '', company: '' },
    updates,
  },
});

export const allFields = (claim: string) => ({
  howIWork: claim,
  targetProblems: claim,
  careerDirection: claim,
  workPace: claim,
});

export type GroundingTuple = readonly [string, string, globalThis.Record<string, unknown>];

export type StudioHttpReq = {
  readonly mode: 'default' | 'interview';
  readonly message: string;
  readonly turns?: ReadonlyArray<{ readonly said: string; readonly answer: string }>;
  readonly claim: string;
  readonly updates: StudioProfileUpdates;
};

export type StudioHttpTimedResponse = {
  readonly status: number;
  readonly body: StudioAnswer;
  readonly ms: number;
};

export type ChatCase = {
  readonly id: string;
  readonly source: string;
  readonly claim: string;
  readonly accept: boolean;
  readonly stages?: ReadonlyArray<ChatCompanyStage>;
  readonly acceptStages?: boolean;
};
