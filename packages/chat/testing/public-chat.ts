import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { addTechnologyServer } from '@repo/bank/commands/add-technology.server';
import { markPrivateServer } from '@repo/bank/commands/mark-private.server';
import type { PublicChatEvent } from '@repo/chat/contract/public-chat';
import type { askPublicRouteWith } from '@repo/chat/runtime/routes.server';
import { ChatTest } from '@repo/chat/testing/chat';
import * as Actor from '@repo/identity/testing/actor';
import type { Model } from '@repo/model/service/model';
import { editProfileServer } from '@repo/profile/commands/edit-profile.server';
import * as SyncDb from '@repo/sync/service/database';
import { Effect, Layer, Schema } from 'effect';
import { HttpServerRequest, HttpServerResponse } from 'effect/http';

/*
 * The helpers of the public chat tests: a visitor's question, the answer read
 * whole, and a bank with a private role, a private project and a private fact.
 */

const at = '2026-11-21T12:00:00.000Z';

const decodePublicChatEventLine = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Union([
      Schema.Struct({ type: Schema.Literal('text'), text: Schema.String }),
      Schema.Struct({ type: Schema.Literal('done'), known: Schema.Boolean }),
      Schema.Struct({ type: Schema.Literal('failed'), reason: Schema.String }),
    ]),
  ),
);

export type Answer = {
  readonly status: number;
  readonly headers: Headers;
  readonly events: PublicChatEvent[];
  readonly body: string;
};

/** Asks the public chat as a visitor, and reads the whole answer. */
export function ask(
  route: ReturnType<typeof askPublicRouteWith>,
  body: unknown,
  visitor = '203.0.113.7',
  headers: globalThis.Record<string, string> = {},
) {
  return route
    .handle(
      HttpServerRequest.fromWeb(
        new Request('http://api.test/public/chat', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-visitor-address': visitor,
            ...headers,
          },
          body: JSON.stringify(body),
        }),
      ),
    )
    .pipe(
      Effect.map((response) => HttpServerResponse.toWeb(response)),
      Effect.flatMap((response) =>
        Effect.promise(async (): Promise<Answer> => {
          const text = await response.text();
          const events =
            response.headers.get('content-type')?.startsWith('application/x-ndjson') === true
              ? text
                  .split('\n')
                  .filter(Boolean)
                  .map((line) => decodePublicChatEventLine(line))
              : [];
          return {
            status: response.status,
            headers: response.headers,
            events,
            body: text,
          };
        }),
      ),
    );
}

export const textOf = (answer: Answer) =>
  answer.events.flatMap((event) => (event.type === 'text' ? [event.text] : [])).join('');

/**
 * A profile, and a bank with a private role, a private project and a private
 * fact. Next.js is on the public project and on the private one, Elixir only
 * on the private project, and Haskell only on a project of the private role.
 */
export const fill = Effect.gen(function* () {
  const context = { db: yield* SyncDb.Database, actor: Actor.testActor };
  yield* editProfileServer.run(
    {
      name: 'Robin Vale',
      headline: 'Platform engineer',
      email: 'robin@example.com',
      voice: 'Dry, short sentences. Says "shipped" a lot.',
      at,
    },
    context,
  );
  yield* addRoleServer.run(
    {
      id: 'role-a',
      employer: 'Quillfeather Systems',
      title: 'Staff engineer',
      start: '2022-03',
      at,
    },
    context,
  );
  yield* addProjectServer.run(
    { id: 'project-a', roleId: 'role-a', name: 'Payments queue', at },
    context,
  );
  yield* addFactServer.run(
    {
      id: 'fact-a',
      projectId: 'project-a',
      text: 'Failed payments fell to 0.6%.',
      at,
    },
    context,
  );
  yield* addFactServer.run(
    {
      id: 'fact-b',
      projectId: 'project-a',
      text: 'A churn number of 41% that stays private.',
      at,
    },
    context,
  );
  yield* markPrivateServer.run({ record: 'fact', id: 'fact-b', private: true, at }, context);
  yield* addProjectServer.run(
    { id: 'project-b', roleId: 'role-a', name: 'Project Lanternfish', at },
    context,
  );
  yield* addFactServer.run(
    { id: 'fact-c', projectId: 'project-b', text: 'The Mirelight launch.', at },
    context,
  );
  yield* markPrivateServer.run({ record: 'project', id: 'project-b', private: true, at }, context);
  yield* addRoleServer.run(
    {
      id: 'role-b',
      employer: 'Cobalt Ledger',
      title: 'Contractor',
      start: '2020-01',
      at,
    },
    context,
  );
  yield* addProjectServer.run(
    { id: 'project-c', roleId: 'role-b', name: 'Ledger sync', at },
    context,
  );
  yield* markPrivateServer.run({ record: 'role', id: 'role-b', private: true, at }, context);
  for (const [projectId, key, name] of [
    ['project-a', 'nextjs', 'Next.js'],
    ['project-b', 'nextjs', 'Next.js'],
    ['project-b', 'elixir', 'Elixir'],
    ['project-c', 'haskell', 'Haskell'],
  ] as const) {
    yield* addTechnologyServer.run({ projectId, key, name, at }, context);
  }
});

/** A test with a fresh database and the given model, for the test to run. */
export function withChat<A, E>(
  model: Layer.Layer<Model>,
  effect: Effect.Effect<A, E, Model | Layer.Success<ReturnType<typeof ChatTest>>>,
) {
  return effect.pipe(Effect.provide(Layer.merge(ChatTest(), model)));
}
