import { mkdirSync } from 'node:fs';
import path from 'node:path';

import { BunHttpServer, BunRuntime } from '@effect/platform-bun';
import { JobBoardsLive } from '@repo/jobs/service/job-boards';
import { ModelLive } from '@repo/model/runtime/claude.server';
import { WebhookSignatureLive } from '@repo/notes/service/webhook-signature';
import { DatabaseSqliteFile } from '@repo/sync/runtime/database.bun.server';
import { Config, Effect, Layer } from 'effect';

import { identity } from '@/identity';
import { api } from '@/server';

/** The SQLite file of the API under Bun, in the `.data/` of the worktree. */
const databaseFile = '.data/api.sqlite';

/**
 * The composition root of the API under Bun. It selects each Layer: SQLite in
 * `.data/api.sqlite`, the same engine that the Durable Object runs. The job
 * boards are the public APIs of Greenhouse, Lever and Ashby. The model is the
 * Claude API when `ANTHROPIC_API_KEY` is set, and not connected otherwise.
 */
const database = Layer.unwrap(
  Effect.sync(() => {
    // SQLite creates its file but not the folders above it.
    mkdirSync(path.dirname(databaseFile), { recursive: true });
    return DatabaseSqliteFile(databaseFile);
  }),
);

const http = Layer.unwrap(
  Effect.map(Config.Port('PORT').pipe(Config.withDefault(4000)), (port) =>
    BunHttpServer.layer({ port }),
  ),
);

BunRuntime.runMain(
  Layer.launch(
    api(database).pipe(
      Layer.provide(identity),
      Layer.provide(WebhookSignatureLive),
      Layer.provide(JobBoardsLive),
      Layer.provide(ModelLive),
      Layer.provide(http),
    ),
  ),
);
