import { uploadAgentStats } from '@repo/bank/contract/agent-stats';
import { readAgentStats } from '@repo/bank/contract/agent-stats-check';
import { readPublicBank } from '@repo/bank/contract/bank';
import { publicBankOf } from '@repo/bank/contract/public';
import { readBank } from '@repo/bank/repo/bank';
import { syncAgentStats } from '@repo/bank/service/agent-stats';
import { Owner } from '@repo/identity/service/owner';
import { ServiceTokens } from '@repo/identity/service/service-tokens';
import { boundedText, maxBodyBytes } from '@repo/sync/service/body.server';
import { Database } from '@repo/sync/service/database';
import { defineRoute } from '@repo/sync/service/routes';
import { commitAsSystem } from '@repo/sync/service/system-write';
import { Clock, Effect } from 'effect';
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

/** What each refusal of the service token answers. */
const refusals = {
  'not-set-up': [503, 'The API names no service token for agent stats.'],
  'no-token': [401, 'The request carries no Cloudflare Access token for agent stats.'],
  refused: [403, 'This token may not send agent stats.'],
  unavailable: [503, 'The keys of Cloudflare Access could not be read. Try again later.'],
} as const;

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
    const caller = yield* (yield* ServiceTokens)
      .actorFor(request.headers, 'agent-stats')
      .pipe(Effect.result);
    if (caller._tag === 'Failure') {
      const [status, reason] = refusals[caller.failure.reason];
      return answer(status, { reason });
    }
    const { organizationId } = caller.success;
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
