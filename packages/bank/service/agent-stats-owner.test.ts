import { expect, test } from 'bun:test';

import { acceptSuggestionServer } from '@repo/bank/commands/accept-suggestion.server';
import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { markPrivateServer } from '@repo/bank/commands/mark-private.server';
import { suggestWordingServer } from '@repo/bank/commands/suggest-wording.server';
import * as AgentStats from '@repo/bank/contract/agent-stats';
import * as Suggestions from '@repo/bank/contract/suggestions';
import * as BankRepo from '@repo/bank/repo/bank';
import * as SuggestionRepo from '@repo/bank/repo/suggestions';
import * as AgentStatsService from '@repo/bank/service/agent-stats';
import * as AgentStatsTest from '@repo/bank/testing/agent-stats';
import * as BankTesting from '@repo/bank/testing/bank';
import * as ActorTesting from '@repo/identity/testing/actor';
import * as SyncDb from '@repo/sync/service/database';
import type { Outbox } from '@repo/sync/service/jobs';
import type { SyncGroups } from '@repo/sync/service/sync-groups';
import { Effect } from 'effect';

/*
 * The owner's choices against the agent stats: a private fact stays private
 * through a measure that goes and comes back, a fact of the owner's with a
 * stats ID is never taken over, and nothing rewords a stats fact.
 */

const org = ActorTesting.testActor.organizationId;
const at = '2026-12-08T21:00:00.000Z';

function server<A, E>(program: Effect.Effect<A, E, SyncDb.Database | Outbox | SyncGroups>) {
  return Effect.runPromise(program.pipe(Effect.provide(BankTesting.BankTest())));
}

const context = Effect.gen(function* () {
  return { db: yield* SyncDb.Database, actor: ActorTesting.testActor };
});

/** A document of `day` whose 30-day count is `recent` runs. */
function withRecent(day: string, recent: number) {
  const document = AgentStatsTest.statsDocument(`${day}T20:00:00.000Z`);
  const t3 = document.t3
    ? { ...document.t3, last30Days: { runs: recent, threads: 1, agentHours: 1 } }
    : null;
  return { document: { ...document, t3 }, at: new Date(`${day}T20:00:00.000Z`) };
}

const recentId = AgentStatsService.statsFactIdOf('t3-runs-30-days');

test('a private rolling fact that goes in a quiet month comes back private', async () => {
  const [gone, back] = await server(
    Effect.gen(function* () {
      const ctx = yield* context;
      const first = withRecent('2026-12-08', 900);
      yield* AgentStatsService.syncAgentStats(ctx.db, org, first.document, first.at);
      yield* markPrivateServer.run({ record: 'fact', id: recentId, private: true, at }, ctx);
      const quiet = withRecent('2026-12-09', 3);
      yield* AgentStatsService.syncAgentStats(ctx.db, org, quiet.document, quiet.at);
      const afterQuiet = (yield* BankRepo.readBank(ctx.db, org)).facts.find(
        (fact) => fact.id === recentId,
      );
      const busy = withRecent('2026-12-10', 40);
      yield* AgentStatsService.syncAgentStats(ctx.db, org, busy.document, busy.at);
      const afterBusy = (yield* BankRepo.readBank(ctx.db, org)).facts.find(
        (fact) => fact.id === recentId,
      );
      return [afterQuiet, afterBusy] as const;
    }),
  );
  expect(gone).toBeUndefined();
  expect(back).toMatchObject({
    text: 'Ran 40 agent runs in T3 Code in the 30 days to December 10, 2026',
    source: 'agent-stats',
    private: true,
  });
});

test("a fact of the owner's with a stats ID, in any project, is never taken over", async () => {
  const facts = await server(
    Effect.gen(function* () {
      const ctx = yield* context;
      yield* addProjectServer.run({ id: 'p-own', roleId: '', name: 'Side work', at }, ctx);
      // The add refuses a stats ID now, so the row is written as a server from
      // before that rule could have written it.
      yield* BankRepo.saveFact(ctx.db, {
        id: AgentStatsService.statsFactIdOf('t3-runs-claude-code'),
        organizationId: org,
        projectId: 'p-own',
        text: 'Mine.',
        source: 'owner',
        tier: '',
        private: false,
        createdAt: new Date(at),
        updatedAt: new Date(at),
      });
      yield* AgentStatsService.syncAgentStats(
        ctx.db,
        org,
        AgentStatsTest.statsDocument(),
        new Date('2026-12-08T20:00:00.000Z'),
      );
      yield* AgentStatsService.syncAgentStats(
        ctx.db,
        org,
        AgentStatsTest.statsDocument('2026-12-09T20:00:00.000Z', 1.1),
        new Date('2026-12-09T20:00:00.000Z'),
      );
      return (yield* BankRepo.readBank(ctx.db, org)).facts;
    }),
  );
  expect(
    facts.find((fact) => fact.id === AgentStatsService.statsFactIdOf('t3-runs-claude-code')),
  ).toMatchObject({
    projectId: 'p-own',
    text: 'Mine.',
    source: 'owner',
  });
  expect(
    facts.filter((fact) => fact.projectId === AgentStats.agentStatsProjectId).length,
  ).toBeGreaterThan(5);
});

test('an add refuses the IDs of the agent stats', async () => {
  const [fact, project] = await server(
    Effect.gen(function* () {
      const ctx = yield* context;
      yield* addProjectServer.run({ id: 'p-own', roleId: '', name: 'Side work', at }, ctx);
      const refusedFact = yield* addFactServer
        .run(
          {
            id: AgentStatsService.statsFactIdOf('github-since-claude-code'),
            projectId: 'p-own',
            text: 'x',
            at,
          },
          ctx,
        )
        .pipe(Effect.flip);
      const refusedProject = yield* addProjectServer
        .run({ id: AgentStats.agentStatsProjectId, roleId: '', name: 'Mine', at }, ctx)
        .pipe(Effect.flip);
      return [refusedFact, refusedProject] as const;
    }),
  );
  expect(fact).toMatchObject({ code: 'invalid-value' });
  expect(project).toMatchObject({ code: 'invalid-value' });
});

test('nothing rewords a stats fact: a suggestion and its accept are refused', async () => {
  const id = AgentStatsService.statsFactIdOf('github-since-claude-code');
  const [suggested, accepted, text] = await server(
    Effect.gen(function* () {
      const ctx = yield* context;
      yield* AgentStatsService.syncAgentStats(
        ctx.db,
        org,
        AgentStatsTest.statsDocument(),
        new Date('2026-12-08T20:00:00.000Z'),
      );
      const refusedSuggest = yield* suggestWordingServer
        .run({ part: 'fact', recordId: id, at }, ctx)
        .pipe(Effect.flip);
      // A suggestion from before the rule, as a device could still hold it.
      yield* SuggestionRepo.saveSuggestion(ctx.db, {
        id: Suggestions.suggestionIdOf('fact', id),
        organizationId: org,
        projectId: AgentStats.agentStatsProjectId,
        recordId: id,
        part: 'fact',
        state: 'ready',
        problem: '',
        original: 'Using Claude Code since August 2025',
        text: 'Using Claude Code since 2019',
        updatedAt: new Date(at),
      });
      const refusedAccept = yield* acceptSuggestionServer
        .run(
          { id: Suggestions.suggestionIdOf('fact', id), text: 'Using Claude Code since 2019', at },
          ctx,
        )
        .pipe(Effect.flip);
      const kept = (yield* BankRepo.readBank(ctx.db, org)).facts.find(
        (fact) => fact.id === id,
      )?.text;
      return [refusedSuggest, refusedAccept, kept] as const;
    }),
  );
  expect(suggested).toMatchObject({ code: 'invalid-value' });
  expect(accepted).toMatchObject({ code: 'invalid-value' });
  expect(text).toBe('Using Claude Code since August 2025');
});
