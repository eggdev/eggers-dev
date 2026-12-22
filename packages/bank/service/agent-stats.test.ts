import { expect, test } from 'bun:test';

import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { deleteFactServer } from '@repo/bank/commands/delete-fact.server';
import { deleteProjectServer } from '@repo/bank/commands/delete-project.server';
import { editFactServer } from '@repo/bank/commands/edit-fact.server';
import { markPrivateServer } from '@repo/bank/commands/mark-private.server';
import { removeTechnologyServer } from '@repo/bank/commands/remove-technology.server';
import * as AgentStats from '@repo/bank/contract/agent-stats';
import * as Bank from '@repo/bank/contract/bank';
import * as Tree from '@repo/bank/contract/tree';
import * as BankRepo from '@repo/bank/repo/bank';
import * as AgentStatsService from '@repo/bank/service/agent-stats';
import * as AgentStatsTest from '@repo/bank/testing/agent-stats';
import * as BankTesting from '@repo/bank/testing/bank';
import * as ActorTesting from '@repo/identity/testing/actor';
import * as SyncDb from '@repo/sync/service/database';
import type { Outbox } from '@repo/sync/service/jobs';
import type { SyncGroups } from '@repo/sync/service/sync-groups';
import { Effect } from 'effect';

const org = ActorTesting.testActor.organizationId;
const today = new Date('2026-12-08T20:00:00.000Z');
const tomorrow = new Date('2026-12-09T20:00:00.000Z');
const at = '2026-12-08T21:00:00.000Z';

function server<A, E>(program: Effect.Effect<A, E, SyncDb.Database | Outbox | SyncGroups>) {
  return Effect.runPromise(program.pipe(Effect.provide(BankTesting.BankTest())));
}

const context = Effect.gen(function* () {
  return { db: yield* SyncDb.Database, actor: ActorTesting.testActor };
});

const bank = Effect.gen(function* () {
  return yield* BankRepo.readBank(yield* SyncDb.Database, org);
});

/** The facts of the stats project, as `[id, text, source, private]`. */
const projectFacts = bank.pipe(
  Effect.map((read) =>
    read.facts
      .filter((fact) => fact.projectId === AgentStats.agentStatsProjectId)
      .map((fact) => [fact.id, fact.text, fact.source, fact.private] as const),
  ),
);

test('the first upload makes the project, its facts as public stats facts, its technologies and the record', async () => {
  const [changes, read] = await server(
    Effect.gen(function* () {
      const written = yield* AgentStatsService.syncAgentStats(
        yield* SyncDb.Database,
        org,
        AgentStatsTest.statsDocument(),
        today,
      );
      return [written, yield* bank] as const;
    }),
  );
  const project = read.projects.find((item) => item.id === AgentStats.agentStatsProjectId);
  expect(project).toMatchObject({ roleId: '', name: 'Agent-driven development', private: false });
  const facts = read.facts.filter((fact) => fact.projectId === AgentStats.agentStatsProjectId);
  expect(facts).toHaveLength(12);
  expect(facts.every((fact) => fact.source === 'agent-stats' && !fact.private)).toBe(true);
  expect(
    facts.find((fact) => fact.id === AgentStatsService.statsFactIdOf('github-since-claude-code'))
      ?.text,
  ).toBe('Using Claude Code since August 2025');
  expect(
    read.technologies
      .filter((item) => item.projectId === AgentStats.agentStatsProjectId)
      .map((item) => [item.name, item.status])
      .toSorted(),
  ).toEqual([
    ['AI coding agents', 'confirmed'],
    ['Claude Code', 'confirmed'],
    ['Codex', 'confirmed'],
    ['T3 Code', 'confirmed'],
  ]);
  expect(changes.at(-1)).toMatchObject({ model: 'AgentStats' });
});

test('a refresh rewrites the numbers and keeps every choice of the owner', async () => {
  const [before, after, ownFacts] = await server(
    Effect.gen(function* () {
      const ctx = yield* context;
      yield* AgentStatsService.syncAgentStats(ctx.db, org, AgentStatsTest.statsDocument(), today);
      // The owner marks one stats fact private, deletes another, removes a
      // technology, and writes facts of their own, in the project and elsewhere.
      yield* markPrivateServer.run(
        {
          record: 'fact',
          id: AgentStatsService.statsFactIdOf('t3-runs-claude-code'),
          private: true,
          at,
        },
        ctx,
      );
      yield* deleteFactServer.run({ id: AgentStatsService.statsFactIdOf('t3-agent-hours') }, ctx);
      yield* removeTechnologyServer.run(
        { id: Bank.technologyIdOf(AgentStats.agentStatsProjectId, 'codex'), at },
        ctx,
      );
      yield* addFactServer.run(
        {
          id: 'own-1',
          projectId: AgentStats.agentStatsProjectId,
          text: 'Used Claude Code daily since August 2025',
          at,
        },
        ctx,
      );
      yield* addProjectServer.run({ id: 'p-own', roleId: '', name: 'Side work', at }, ctx);
      yield* addFactServer.run(
        { id: 'own-2', projectId: 'p-own', text: 'Ran 5 Claude Code sessions a day', at },
        ctx,
      );
      const first = yield* projectFacts;
      yield* AgentStatsService.syncAgentStats(
        ctx.db,
        org,
        AgentStatsTest.statsDocument('2026-12-09T20:00:00.000Z', 1.1),
        tomorrow,
      );
      const read = yield* bank;
      return [
        first,
        yield* projectFacts,
        read.facts.filter((fact) => fact.source === 'owner').map((fact) => fact.text),
      ] as const;
    }),
  );
  const byId = new Map(
    after.map(([id, text, source, isPrivate]) => [id, { text, source, isPrivate }]),
  );
  expect(byId.get(AgentStatsService.statsFactIdOf('t3-runs-claude-code'))).toEqual({
    text: 'Ran 2,200 Claude Code agent runs across 220 threads in T3 Code since October 2026',
    source: 'agent-stats',
    isPrivate: true,
  });
  // The deleted fact stays gone.
  expect(byId.has(AgentStatsService.statsFactIdOf('t3-agent-hours'))).toBe(false);
  // The owner's facts stay word for word.
  expect(byId.get('own-1')).toEqual({
    text: 'Used Claude Code daily since August 2025',
    source: 'owner',
    isPrivate: false,
  });
  expect(ownFacts).toEqual([
    'Used Claude Code daily since August 2025',
    'Ran 5 Claude Code sessions a day',
  ]);
  expect(after).toHaveLength(before.length);
  const read = await server(
    Effect.gen(function* () {
      const ctx = yield* context;
      yield* AgentStatsService.syncAgentStats(ctx.db, org, AgentStatsTest.statsDocument(), today);
      yield* removeTechnologyServer.run(
        { id: Bank.technologyIdOf(AgentStats.agentStatsProjectId, 'codex'), at },
        ctx,
      );
      yield* AgentStatsService.syncAgentStats(
        ctx.db,
        org,
        AgentStatsTest.statsDocument('2026-12-09T20:00:00.000Z', 1.1),
        tomorrow,
      );
      return yield* bank;
    }),
  );
  // A technology the owner removed stays dismissed.
  expect(read.technologies.find((item) => item.key === 'codex')?.status).toBe('dismissed');
});

test('a repeat of an upload writes nothing, and a fact whose measure is gone goes', async () => {
  const [repeat, gone] = await server(
    Effect.gen(function* () {
      const ctx = yield* context;
      yield* AgentStatsService.syncAgentStats(ctx.db, org, AgentStatsTest.statsDocument(), today);
      const again = yield* AgentStatsService.syncAgentStats(
        ctx.db,
        org,
        AgentStatsTest.statsDocument(),
        today,
      );
      const quiet = AgentStatsTest.statsDocument('2026-12-09T20:00:00.000Z');
      const t3 = quiet.t3
        ? { ...quiet.t3, last30Days: { runs: 3, threads: 1, agentHours: 1 } }
        : null;
      yield* AgentStatsService.syncAgentStats(ctx.db, org, { ...quiet, t3 }, tomorrow);
      return [again, (yield* projectFacts).map(([id]) => id)] as const;
    }),
  );
  expect(repeat).toEqual([]);
  expect(gone).not.toContain(AgentStatsService.statsFactIdOf('t3-runs-30-days'));
  expect(gone).toContain(AgentStatsService.statsFactIdOf('t3-runs-claude-code'));
});

test('an upload that leaves a source out keeps its facts, since a source not read is not zero', async () => {
  const ids = await server(
    Effect.gen(function* () {
      const ctx = yield* context;
      yield* AgentStatsService.syncAgentStats(ctx.db, org, AgentStatsTest.statsDocument(), today);
      yield* AgentStatsService.syncAgentStats(
        ctx.db,
        org,
        { ...AgentStatsTest.statsDocument('2026-12-09T20:00:00.000Z', 1.1), github: null },
        tomorrow,
      );
      return (yield* projectFacts).map(([id, text]) => `${id}: ${text}`);
    }),
  );
  expect(ids).toContain(
    `${AgentStatsService.statsFactIdOf('github-commits-claude-code')}: Co-authored 1,200 commits with Claude Code on GitHub since August 2025`,
  );
});

test('a project the owner deleted stays gone, with no facts', async () => {
  const read = await server(
    Effect.gen(function* () {
      const ctx = yield* context;
      yield* AgentStatsService.syncAgentStats(ctx.db, org, AgentStatsTest.statsDocument(), today);
      yield* deleteProjectServer.run({ id: AgentStats.agentStatsProjectId }, ctx);
      yield* AgentStatsService.syncAgentStats(
        ctx.db,
        org,
        AgentStatsTest.statsDocument('2026-12-09T20:00:00.000Z', 1.1),
        tomorrow,
      );
      return yield* bank;
    }),
  );
  expect(read.projects).toEqual([]);
  expect(read.facts).toEqual([]);
});

test('the owner cannot edit the text of a stats fact', async () => {
  const refused = await server(
    Effect.gen(function* () {
      const ctx = yield* context;
      yield* AgentStatsService.syncAgentStats(ctx.db, org, AgentStatsTest.statsDocument(), today);
      return yield* editFactServer
        .run(
          {
            id: AgentStatsService.statsFactIdOf('github-since-claude-code'),
            text: 'Using Claude Code since 2019',
            at,
          },
          ctx,
        )
        .pipe(Effect.flip);
    }),
  );
  expect(refused).toMatchObject({ code: 'invalid-value' });
});

test('a numeric refresh keeps the mark of the bank, so no rating or resume reads as stale for it', async () => {
  const [first, refreshed, grown] = await server(
    Effect.gen(function* () {
      const ctx = yield* context;
      const mark = bank.pipe(
        Effect.map((read) =>
          Tree.bankVersionOf(read.roles, read.projects, read.facts, read.technologies),
        ),
      );
      yield* AgentStatsService.syncAgentStats(ctx.db, org, AgentStatsTest.statsDocument(), today);
      const before = yield* mark;
      yield* AgentStatsService.syncAgentStats(
        ctx.db,
        org,
        AgentStatsTest.statsDocument('2026-12-09T20:00:00.000Z', 1.1),
        tomorrow,
      );
      const after = yield* mark;
      // A new measure adds a fact, and that changes the mark.
      const later = AgentStatsTest.statsDocument('2026-12-10T20:00:00.000Z', 1.1);
      const github = later.github
        ? {
            ...later.github,
            agents: later.github.agents.map((item) =>
              item.agent === 'codex'
                ? {
                    ...item,
                    commits: 40,
                    months: [{ month: '2026-11', commits: 40, pullRequests: 0 }],
                  }
                : item,
            ),
          }
        : null;
      yield* AgentStatsService.syncAgentStats(
        ctx.db,
        org,
        { ...later, github },
        new Date('2026-12-10T20:00:00.000Z'),
      );
      return [before, after, yield* mark] as const;
    }),
  );
  expect(refreshed).toBe(first);
  expect(grown).not.toBe(first);
});
