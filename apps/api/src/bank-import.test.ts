import { afterAll, beforeAll, expect, test } from 'bun:test';

import * as Import from '@repo/bank/testing/import';
import type { ServiceTokenScope } from '@repo/identity/service/service-tokens';
import { Effect } from 'effect';

import * as Access from '@/access';
import * as Mcp from '@/test/mcp';

let team: Awaited<ReturnType<typeof Mcp.startAccessTeam>>;
beforeAll(async () => {
  team = await Mcp.startAccessTeam();
});
afterAll(() => team.stop());

const importToken = () => team.signed({ aud: Mcp.importAudience, commonName: Mcp.importClientId });

test('only the import token, on its own application, passes for the bank import', async () => {
  const cases: [string, Promise<string> | string, ServiceTokenScope, unknown][] = [
    ['the import token', importToken(), 'bank-import', Access.owner],
    [
      'another token on the import application',
      team.signed({ aud: Mcp.importAudience, commonName: Mcp.statsClientId }),
      'bank-import',
      'refused',
    ],
    [
      "the owner's own token on the import application",
      team.signed({ aud: Mcp.importAudience, email: Mcp.ownerEmail }),
      'bank-import',
      'refused',
    ],
    [
      'the stats token',
      team.signed({ aud: Mcp.statsAudience, commonName: Mcp.statsClientId }),
      'bank-import',
      'no-token',
    ],
    ['the import token for agent stats', importToken(), 'agent-stats', 'no-token'],
    ['no token at all', '', 'bank-import', 'no-token'],
  ];
  for (const [name, value, scope, expected] of cases) {
    const actual: unknown = await team.machineOf(Mcp.assertion(await value), scope);
    expect(actual, name).toEqual(expected);
  }
  expect(await team.machineOf(Mcp.assertion(await importToken()), 'bank-import', false)).toBe(
    'not-set-up',
  );
});

type Answer = {
  readonly status: number;
  readonly body: globalThis.Record<string, unknown>;
};

/** Calls the import route of a whole API with these headers, and gives the status and the JSON. */
function callerOf(base: string) {
  return (headers: globalThis.Record<string, string>, body: unknown) =>
    Effect.promise(() =>
      fetch(new URL('/studio/bank-import', base), {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: typeof body === 'string' ? body : JSON.stringify(body),
      }).then(async (response): Promise<Answer> => ({
        status: response.status,
        body: (await response.json()) as globalThis.Record<string, unknown>,
      })),
    );
}

/** Whether each item of an answer was added, or would be. */
const added = (answer: Answer) =>
  (answer.body['items'] as ReadonlyArray<globalThis.Record<string, unknown>>).map(
    (item) => item['added'] ?? item['wouldAdd'],
  );

test('on the whole API, the import token imports a block once, and every other caller is refused', async () => {
  const text = `\`\`\`bank-import\n${JSON.stringify(Import.minedBlock)}\n\`\`\``;
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const call = callerOf(yield* Mcp.baseUrl);
      const machine = Mcp.assertion(yield* Effect.promise(importToken));
      const stats = Mcp.assertion(
        yield* Effect.promise(() =>
          team.signed({ aud: Mcp.statsAudience, commonName: Mcp.statsClientId }),
        ),
      );
      const person = Mcp.assertion(
        yield* Effect.promise(() =>
          team.signed({ aud: Mcp.importAudience, email: Mcp.ownerEmail }),
        ),
      );
      return {
        stranger: yield* call({}, { text }),
        stats: yield* call(stats, { text }),
        person: yield* call(person, { text }),
        notJson: yield* call(machine, 'text'),
        noText: yield* call(machine, { roleId: 'r1' }),
        dryRun: yield* call(machine, { text, dryRun: true }),
        first: yield* call(machine, { text }),
        second: yield* call(machine, { text }),
        unknownRole: yield* call(machine, { text, roleId: 'r-gone' }),
        roles: yield* call(machine, { text: '', dryRun: true }),
      };
    }).pipe(Effect.provide(team.fullApi(true))),
  );
  expect(result.stranger.status).toBe(401);
  expect(result.stats.status).toBe(401);
  expect(result.person).toEqual({
    status: 403,
    body: { reason: 'This token may not import into the bank.' },
  });
  expect(result.notJson.status).toBe(400);
  expect(result.noText.status).toBe(400);
  expect(result.dryRun.status).toBe(200);
  expect(added(result.dryRun)).toEqual([true, true, true, false, true, true, true, true]);
  expect(result.first.status).toBe(200);
  expect(added(result.first)).toEqual([true, true, true, false, true, true, true, true]);
  expect(result.second.status).toBe(200);
  expect(added(result.second).every((item) => item === false)).toBe(true);
  expect(result.unknownRole.status).toBe(404);
  expect(result.unknownRole.body['reason']).toBe('No role in the bank has the ID "r-gone".');
  expect(result.roles.body).toMatchObject({
    problem: 'Paste a bank-import block first.',
    roles: [{ employer: 'Quillby', start: '2019-04', end: '2022-08', kind: 'job' }],
  });
});

test('until its secrets are set, the import route answers 503', async () => {
  const answer = await Effect.runPromise(
    Effect.gen(function* () {
      const call = callerOf(yield* Mcp.baseUrl);
      return yield* call(Mcp.assertion(yield* Effect.promise(importToken)), {
        text: '',
      });
    }).pipe(Effect.provide(team.fullApi(false))),
  );
  expect(answer).toEqual({
    status: 503,
    body: { reason: 'The API names no service token for the bank import.' },
  });
});
