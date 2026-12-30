import { ServiceTokens } from '@repo/identity/service/service-tokens';
import type { ServerChange } from '@repo/sync/commands/server-change.server';
import * as BodyServer from '@repo/sync/service/body.server';
import type { Database } from '@repo/sync/service/database';
import type { EventLog } from '@repo/sync/service/event-log';
import type { Outbox } from '@repo/sync/service/jobs';
import type { SyncGroups } from '@repo/sync/service/sync-groups';
import { Effect, Layer, Result } from 'effect';
import { HttpRouter, HttpServerResponse } from 'effect/http';

import { runBankTool } from '@/mcp/bank-tools';
import { runChatTool } from '@/mcp/chat-tools';
import * as Helpers from '@/mcp/helpers';
import { runJobsTool } from '@/mcp/jobs-tools';
import { handleMcpMessage } from '@/mcp/protocol';
import type { ToolCallOutput } from '@/mcp/protocol';
import * as ReadonlyMcp from '@/mcp/readonly';
import { runReferencesTool } from '@/mcp/references-tools';

const noStore = { 'cache-control': 'no-store' };

const mcpRefusals = {
  'not-set-up': [503, 'The API names no service token for MCP.'],
  'no-token': [401, 'The request carries no Cloudflare Access token for MCP.'],
  refused: [403, 'This token may not use the studio MCP.'],
  unavailable: [503, 'The keys of Cloudflare Access could not be read. Try again later.'],
} as const;

function headerOf(
  headers: Readonly<globalThis.Record<string, string | ReadonlyArray<string> | undefined>>,
  name: string,
): string | undefined {
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === name) {
      return typeof value === 'string' ? value : value?.[0];
    }
  }
  return undefined;
}

/**
 * Stateless Streamable HTTP MCP endpoint at `POST /studio/mcp`.
 * Authenticates strictly via the `mcp` service token scope, honors
 * `X-Eggers-Mcp-Mode: readonly`, and executes all writes through the validated
 * server command handlers via `settle`.
 */
export function McpRoute<R>(serverChanges: ReadonlyArray<ServerChange<R>>) {
  const commands = Helpers.buildCommandMap(serverChanges);
  return Layer.effectDiscard(
    Effect.gen(function* () {
      const router = yield* HttpRouter.HttpRouter;
      const services = yield* Effect.context<
        R | Database | EventLog | Outbox | ServiceTokens | SyncGroups
      >();
      yield* router.add('POST', '/studio/mcp', (request) =>
        Effect.gen(function* () {
          const caller = yield* (yield* ServiceTokens)
            .actorFor(request.headers, 'mcp')
            .pipe(Effect.result);
          if (Result.isFailure(caller)) {
            const [status, reason] = mcpRefusals[caller.failure.reason];
            return HttpServerResponse.jsonUnsafe({ reason }, { status, headers: noStore });
          }
          const mode = ReadonlyMcp.parseMcpMode(
            headerOf(request.headers, ReadonlyMcp.mcpModeHeader),
          );
          if (mode === 'invalid') {
            return HttpServerResponse.jsonUnsafe(
              ReadonlyMcp.readOnlyForbiddenPayload(null, ReadonlyMcp.invalidModeForbiddenMessage),
              { status: 403, headers: noStore },
            );
          }
          const body = yield* BodyServer.boundedText(request);
          if (body === 'too-large') {
            return HttpServerResponse.jsonUnsafe(
              { reason: 'Request body exceeds the 64 KB limit.' },
              { status: 413, headers: noStore },
            );
          }
          if (mode === 'readonly') {
            const call = ReadonlyMcp.inspectToolCall(body);
            if (call && ReadonlyMcp.isKnownWriteTool(call.name)) {
              return HttpServerResponse.jsonUnsafe(ReadonlyMcp.readOnlyForbiddenPayload(call.id), {
                status: 403,
                headers: noStore,
              });
            }
          }
          const visibleTools =
            mode === 'readonly' ? ReadonlyMcp.readOnlyMcpTools : ReadonlyMcp.allMcpTools;
          const outcome = yield* handleMcpMessage(
            body,
            visibleTools,
            (
              name,
              args,
            ): Effect.Effect<
              ToolCallOutput | 'unknown-tool',
              unknown,
              R | Database | EventLog | Outbox | SyncGroups
            > => {
              if (mode === 'readonly' && !ReadonlyMcp.isReadOnlyTool(name)) {
                return Effect.succeed('unknown-tool' as const);
              }
              const bank = runBankTool(name, args, commands, caller.success);
              if (bank) {
                return bank;
              }
              const jobs = runJobsTool(name, args, commands, caller.success);
              if (jobs) {
                return jobs;
              }
              const chat = runChatTool(name, args, caller.success);
              if (chat) {
                return chat;
              }
              const references = runReferencesTool(name, args, commands, caller.success);
              if (references) {
                return references;
              }
              return Effect.succeed('unknown-tool' as const);
            },
          );
          if (outcome.status === 202) {
            return HttpServerResponse.empty({ status: 202, headers: noStore });
          }
          return HttpServerResponse.jsonUnsafe(outcome.body, {
            status: outcome.status,
            headers: noStore,
          });
        }).pipe(
          Effect.provideContext(services),
          Effect.catchCause((cause) =>
            Effect.logError('The route POST /studio/mcp failed', cause).pipe(
              Effect.as(
                HttpServerResponse.jsonUnsafe(
                  { reason: 'The server could not answer.' },
                  { status: 500, headers: noStore },
                ),
              ),
            ),
          ),
        ),
      );
    }),
  );
}
