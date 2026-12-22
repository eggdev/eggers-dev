import * as AgentStats from '@repo/bank/contract/agent-stats';
import * as Bank from '@repo/bank/contract/bank';
import * as Credentials from '@repo/bank/contract/credentials';
import * as Suggestions from '@repo/bank/contract/suggestions';
import * as Tree from '@repo/bank/contract/tree';
import type { Waits } from '@repo/sync/contract/command';
import type { CallOf, Fields } from '@repo/sync/contract/fields';
import type { Model, RecordRow } from '@repo/sync/contract/record';
import type { ReadablePool } from '@repo/sync/types/records';
import * as Client from '@repo/sync/ui/client';
import { Effect, Stream } from 'effect';

export const roleIds = Client.recordIds(Bank.roleRecord);

export const role = (id: string) => Client.recordValue(Bank.roleRecord, id);
export const agentStats = Client.recordValue(AgentStats.agentStatsRecord, AgentStats.agentStatsId);

function records<Row extends RecordRow>(pool: ReadablePool, model: Model<Row>): Row[] {
  return pool.ids(model).flatMap((id) => pool.get(model, id) ?? []);
}

function snapshot<A>(read: (pool: ReadablePool) => A) {
  return Stream.unwrap(
    Effect.map(Client.ClientSync, (pool) => Client.watchSnapshot(() => read(pool), pool.onChange)),
  );
}

function treeRecords(pool: ReadablePool) {
  return {
    roles: records(pool, Bank.roleRecord),
    projects: records(pool, Bank.projectRecord),
    facts: records(pool, Bank.factRecord),
  };
}

/** The organization sync group supplies every record needed to build the tree. */
export const bank = snapshot((pool) => {
  const { roles, projects, facts } = treeRecords(pool);
  return Tree.bankTree(roles, projects, facts);
});

export const factCount = Stream.map(bank, Tree.factCountOf).pipe(Stream.changes);

export const technologies = snapshot((pool) => records(pool, Bank.technologyRecord));

const byCreation = (a: { createdAt: string; id: string }, b: { createdAt: string; id: string }) =>
  a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);

export const credentials = snapshot((pool) => ({
  education: records(pool, Credentials.educationRecord).toSorted(byCreation),
  certifications: records(pool, Credentials.certificationRecord).toSorted(byCreation),
}));

export const suggestions = snapshot(
  (pool) => new Map(records(pool, Suggestions.suggestionRecord).map((row) => [row.id, row])),
);

type BankCommandName = (typeof Bank.bankContract.commands)[number]['name'];

/** Runs any declared bank command through the normal optimistic sync path. */
export function runBankCommand<F extends Fields>(
  command: { readonly name: BankCommandName; readonly input: F; readonly waits: Waits },
  input: CallOf<F>,
) {
  return Client.runCommand(command, input);
}
