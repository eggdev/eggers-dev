import { readPublicBank } from '@repo/bank/contract/bank';
import { publicBankOf } from '@repo/bank/contract/public';
import { readBank } from '@repo/bank/repo/bank';
import { Owner } from '@repo/identity/service/owner';
import { Database } from '@repo/sync/service/database';
import { defineRoute } from '@repo/sync/service/routes';
import { Effect } from 'effect';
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
