import { addCertificationServer } from '@repo/bank/commands/add-certification.server';
import { addEducationServer } from '@repo/bank/commands/add-education.server';
import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { addTechnologyServer } from '@repo/bank/commands/add-technology.server';
import * as BankImport from '@repo/bank/contract/import';
import * as ImportPlan from '@repo/bank/contract/import-plan';
import type { ImportTarget } from '@repo/bank/contract/import-plan';
import * as ImportReport from '@repo/bank/contract/import-report';
import type { BankImportBody, ImportRoleSummary } from '@repo/bank/contract/import-report';
import * as ImportSteps from '@repo/bank/contract/import-steps';
import type { ImportStep } from '@repo/bank/contract/import-steps';
import * as Tree from '@repo/bank/contract/tree';
import * as BankRepo from '@repo/bank/repo/bank';
import type { Actor } from '@repo/identity/types/actor';
import * as SyncDb from '@repo/sync/service/database';
import * as SystemWrite from '@repo/sync/service/system-write';
import type { Change } from '@repo/sync/types/protocol';
import { Effect, Match } from 'effect';

/*
 * The machine import: the import screen's plan, run on the server. The
 * block is read with `readImport`, previewed on the bank as it is with
 * `previewImport` and the bank's schools and certifications, and the items
 * of `defaultTicks` go in through the server half of the bank's own add
 * commands, so each is checked as a form's add is. Every add of one import
 * commits in one transaction, and the clients get its changes. Nothing that
 * the bank holds already is ticked, so the same block twice adds nothing
 * the second time. See docs/contributing/architecture/owner-imports-work.md.
 */

export type BankImportRequest = {
  readonly text: string;
  /** Import onto this role, as the screen's `?role=`, or into the bank. */
  readonly roleId: string | undefined;
  readonly dryRun: boolean;
};

export type BankImportResult =
  | { readonly found: false; readonly roles: ReadonlyArray<ImportRoleSummary> }
  | { readonly found: true; readonly body: BankImportBody };

/** The plan of an import: the report body, and the steps of the ticked items. */
type Plan =
  | { readonly found: false; readonly roles: ReadonlyArray<ImportRoleSummary> }
  | {
      readonly found: true;
      readonly body: BankImportBody;
      readonly steps: ReadonlyArray<ImportStep>;
    };

/** Plans an import on the bank as it is in `db`. The first record of the steps takes `base`. */
function planImport(
  db: SyncDb.SqlDatabase,
  organizationId: string,
  request: BankImportRequest,
  base: string,
) {
  return Effect.gen(function* () {
    const bank = yield* BankRepo.readBank(db, organizationId);
    const roles = ImportReport.roleSummaries(bank.roles);
    let target: ImportTarget = { kind: 'bank' };
    if (request.roleId !== undefined) {
      const role = bank.roles.find((candidate) => candidate.id === request.roleId);
      if (!role) {
        const missing: Plan = { found: false, roles };
        return missing;
      }
      target = { kind: 'role', role };
    }
    const read = BankImport.readImport(request.text);
    if (!read.ok) {
      const unread: Plan = {
        found: true,
        body: {
          dryRun: request.dryRun,
          roles,
          problem: read.problem,
          home: null,
          ignored: [],
          items: [],
        },
        steps: [],
      };
      return unread;
    }
    const tree = Tree.bankTree(bank.roles, bank.projects, bank.facts);
    const preview = ImportPlan.previewImport(read.block, tree, target, bank);
    const ticks = ImportPlan.defaultTicks(preview);
    const steps = ImportSteps.importSteps(preview, ticks, base);
    const planned: Plan = {
      found: true,
      body: {
        dryRun: request.dryRun,
        roles,
        home: preview.home ? { id: preview.home.id, employer: preview.home.employer } : null,
        ignored: preview.ignored,
        items: ImportReport.reportOf(preview, ticks, steps, request.dryRun),
      },
      steps,
    };
    return planned;
  });
}

/** Runs each step through the server half of its add command, as the actor, in `db`. */
function writeSteps(
  db: SyncDb.SqlDatabase,
  actor: Actor,
  steps: ReadonlyArray<ImportStep>,
  at: string,
) {
  return Effect.gen(function* () {
    const context = { db, actor };
    const changes: Change[] = [];
    const write = Match.type<ImportStep>().pipe(
      Match.discriminatorsExhaustive('kind')({
        role: ({ input }) => addRoleServer.run({ ...input, at }, context),
        project: ({ input }) => addProjectServer.run({ ...input, at }, context),
        fact: ({ input }) => addFactServer.run({ ...input, at }, context),
        technology: ({ input }) => addTechnologyServer.run({ ...input, at }, context),
        education: ({ input }) => addEducationServer.run({ ...input, at }, context),
        certification: ({ input }) => addCertificationServer.run({ ...input, at }, context),
      }),
    );
    for (const step of steps) {
      const written = yield* write(step);
      changes.push(...written);
    }
    return changes;
  });
}

/**
 * Imports a block as the actor. A dry run, or a plan that adds nothing,
 * only reads. Otherwise the plan is built again inside the transaction, on
 * the bank as it is then, and its adds commit together under the key
 * `bank/import:<base>`: a refused add rolls every one of them back. `base`
 * is a new ID for the first record, and `at` the time of the adds.
 */
export function importBankBlock(
  actor: Actor,
  request: BankImportRequest,
  ids: { readonly base: string; readonly at: string },
) {
  return Effect.gen(function* () {
    const { organizationId } = actor;
    const read = yield* planImport(yield* SyncDb.Database, organizationId, request, ids.base);
    if (!read.found) {
      return { found: false, roles: read.roles } satisfies BankImportResult;
    }
    if (request.dryRun || read.steps.length === 0) {
      return { found: true, body: read.body } satisfies BankImportResult;
    }
    // The plan that the transaction wrote, on the bank as it was then.
    const outcome: { plan: Plan } = { plan: read };
    yield* SystemWrite.commitAsSystem(organizationId, `bank/import:${ids.base}`, (tx) =>
      Effect.gen(function* () {
        const plan = yield* planImport(tx, organizationId, request, ids.base);
        outcome.plan = plan;
        return plan.found ? yield* writeSteps(tx, actor, plan.steps, ids.at) : [];
      }),
    );
    const written = outcome.plan;
    const result: BankImportResult = written.found
      ? { found: true, body: written.body }
      : { found: false, roles: written.roles };
    return result;
  });
}
