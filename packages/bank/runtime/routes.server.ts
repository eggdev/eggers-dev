import { uploadAgentStats } from '@repo/bank/contract/agent-stats';
import { readAgentStats } from '@repo/bank/contract/agent-stats-check';
import { readPublicBank } from '@repo/bank/contract/bank';
import { importBankBlock } from '@repo/bank/contract/import-route';
import { publicBankOf } from '@repo/bank/contract/public';
import { readBank } from '@repo/bank/repo/bank';
import { syncAgentStats } from '@repo/bank/service/agent-stats';
import { importBankBlock as importBlock } from '@repo/bank/service/bank-import';
import { Owner } from '@repo/identity/service/owner';
import { ServiceTokens } from '@repo/identity/service/service-tokens';
import type { ServiceTokenScope } from '@repo/identity/service/service-tokens';
import { boundedText, maxBodyBytes } from '@repo/sync/service/body.server';
import { Database } from '@repo/sync/service/database';
import { bodyOf, defineRoute } from '@repo/sync/service/routes';
import { commitAsSystem } from '@repo/sync/service/system-write';
import { CommandRejected } from '@repo/sync/types/command-rejected';
import { Clock, Effect } from 'effect';
import type { HttpServerRequest } from 'effect/http';
import { HttpServerResponse } from 'effect/http';

/**
 * The public read of the bank. Anyone may call it, so it only reads, and it
 * answers only `publicBankOf`: no role, project, fact, school or
 * certification marked "Private",
 * nothing under a private role or project, no ID, no mark, no time and no
 * sync data. An empty bank answers empty lists. No shared cache keeps the
 * answer, so the next read sees the next edit.
 */
export const readPublicBankRoute = defineRoute(readPublicBank, (request) =>
  Effect.gen(function* () {
    const organizationId = yield* (yield* Owner).organizationOf(request.headers);
    const bank = yield* readBank(yield* Database, organizationId);
    return HttpServerResponse.jsonUnsafe(
      { bank: publicBankOf(bank.roles, bank.projects, bank.facts, bank.technologies, bank) },
      { headers: { 'cache-control': 'no-store' } },
    );
  }),
);

const noStore = { 'cache-control': 'no-store' };

const answer = (status: number, body: Readonly<Record<string, unknown>>) =>
  HttpServerResponse.jsonUnsafe(body, { status, headers: noStore });

/** What each refusal of a scope's service token answers, by what the scope does. */
const refusalsOf = (subject: string, may: string) =>
  ({
    'not-set-up': [503, `The API names no service token for ${subject}.`],
    'no-token': [401, `The request carries no Cloudflare Access token for ${subject}.`],
    refused: [403, `This token may not ${may}.`],
    unavailable: [503, 'The keys of Cloudflare Access could not be read. Try again later.'],
  }) as const;

const refusals: Record<ServiceTokenScope, ReturnType<typeof refusalsOf>> = {
  'agent-stats': refusalsOf('agent stats', 'send agent stats'),
  'bank-import': refusalsOf('the bank import', 'import into the bank'),
};

/** The actor of a machine request for a scope, or the answer that refuses it. */
function machineCaller(request: HttpServerRequest.HttpServerRequest, scope: ServiceTokenScope) {
  return Effect.gen(function* () {
    const caller = yield* (yield* ServiceTokens)
      .actorFor(request.headers, scope)
      .pipe(Effect.result);
    if (caller._tag === 'Success') {
      return { ok: true, actor: caller.success } as const;
    }
    const [status, reason] = refusals[scope][caller.failure.reason];
    return { ok: false, refusal: answer(status, { reason }) } as const;
  });
}

/** The SHA-256 of a text, in hex: the key of one upload, so a repeat commits once. */
const digestOf = (text: string) =>
  Effect.promise(() => crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))).pipe(
    Effect.map((bytes) =>
      Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join(''),
    ),
  );

/**
 * The upload of the agent stats. Only the service token of the scope
 * `agent-stats` may call it, as the owner's organization; the owner's own
 * token and every other one is refused. The body must be exactly one
 * `AgentStatsDocument`. A repeat of one upload commits once, and an upload
 * that changes nothing writes nothing.
 */
export const uploadAgentStatsRoute = defineRoute(uploadAgentStats, (request) =>
  Effect.gen(function* () {
    const caller = yield* machineCaller(request, 'agent-stats');
    if (!caller.ok) {
      return caller.refusal;
    }
    const { organizationId } = caller.actor;
    const text = yield* boundedText(request);
    if (text === 'too-large') {
      return answer(413, { reason: `A document is at most ${String(maxBodyBytes / 1024)} KB.` });
    }
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      return answer(400, { reason: 'The body is not JSON.' });
    }
    const now = yield* Clock.currentTimeMillis;
    const read = readAgentStats(value, now);
    if ('problem' in read) {
      return answer(400, { reason: read.problem });
    }
    const key = yield* digestOf(text);
    yield* commitAsSystem(organizationId, `bank/agent-stats:${key}`, (tx) =>
      syncAgentStats(tx, organizationId, read.document, new Date(now)),
    );
    return answer(200, { asOf: read.document.asOf });
  }),
);

/**
 * The machine import of a bank-import block. Only the service token of the
 * scope `bank-import` may call it, as the owner. It runs the import screen's
 * plan with its default ticks: nothing that the bank holds already goes in,
 * so the same block twice adds nothing the second time. `dryRun` writes
 * nothing. A `roleId` that is not in the bank answers 404. A block that
 * cannot be read answers 200 with its `problem` and every role, so an empty
 * dry run lists the roles.
 */
export const importBankBlockRoute = defineRoute(importBankBlock, (request) =>
  Effect.gen(function* () {
    const caller = yield* machineCaller(request, 'bank-import');
    if (!caller.ok) {
      return caller.refusal;
    }
    const text = yield* boundedText(request);
    if (text === 'too-large') {
      return answer(413, {
        reason: `A request is at most ${String(maxBodyBytes / 1024)} KB. Send one block at a time.`,
      });
    }
    const body = bodyOf(importBankBlock, text);
    if (!body) {
      return answer(400, {
        reason: 'The body is JSON with "text", a string, and optional "roleId" and "dryRun".',
      });
    }
    const at = new Date(yield* Clock.currentTimeMillis).toISOString();
    const done = yield* importBlock(
      caller.actor,
      { text: body.text, roleId: body.roleId ?? undefined, dryRun: body.dryRun ?? false },
      { base: crypto.randomUUID(), at },
    ).pipe(Effect.result);
    if (done._tag === 'Failure') {
      if (done.failure instanceof CommandRejected) {
        return answer(422, { reason: `Nothing was added. ${done.failure.reason}` });
      }
      return yield* Effect.fail(done.failure);
    }
    const result = done.success;
    if (!result.found) {
      return answer(404, {
        reason: `No role in the bank has the ID "${body.roleId ?? ''}".`,
        roles: result.roles,
      });
    }
    return answer(200, result.body);
  }),
);
