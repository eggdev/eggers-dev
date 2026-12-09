import { addCertificationServer } from '@repo/bank/commands/add-certification.server';
import { addEducationServer } from '@repo/bank/commands/add-education.server';
import { addFactServer } from '@repo/bank/commands/add-fact.server';
import { addProjectServer } from '@repo/bank/commands/add-project.server';
import { addRoleServer } from '@repo/bank/commands/add-role.server';
import { addTechnologyServer } from '@repo/bank/commands/add-technology.server';
import { readImport } from '@repo/bank/contract/import';
import { defaultTicks, previewImport } from '@repo/bank/contract/import-plan';
import type { ImportTarget } from '@repo/bank/contract/import-plan';
import { reportOf, roleSummaries } from '@repo/bank/contract/import-report';
import type { ImportRoleSummary, ReportItem } from '@repo/bank/contract/import-report';
import { importSteps } from '@repo/bank/contract/import-steps';
import type { ImportStep } from '@repo/bank/contract/import-steps';
import { bankTree } from '@repo/bank/contract/tree';
import { readBank } from '@repo/bank/repo/bank';
import type { Actor } from '@repo/identity/types/actor';
import { Database } from '@repo/sync/service/database';
import type { DrizzleDatabase } from '@repo/sync/service/database';
import { commitAsSystem } from '@repo/sync/service/system-write';
import type { Change } from '@repo/sync/types/protocol';
import { Effect } from 'effect';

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

/** What the route answers for an import that it could run. */
type BankImportBody = {
  readonly dryRun: boolean;
  readonly roles: ReadonlyArray<ImportRoleSummary>;
  /** Why the block could not be read. Nothing is added then. */
  readonly problem?: string;
  /** The role that the projects go to, or null for a new role or for no employer. */
  readonly home: { readonly id: string; readonly employer: string } | null;
  /** What the import leaves out of the block, as sentences, such as the role on a role. */
  readonly ignored: ReadonlyArray<string>;
  readonly items: ReadonlyArray<ReportItem>;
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
  db: DrizzleDatabase,
  organizationId: string,
  request: BankImportRequest,
  base: string,
) {
  return Effect.gen(function* () {
    const bank = yield* readBank(db, organizationId);
    const roles = roleSummaries(bank.roles);
    let target: ImportTarget = { kind: 'bank' };
    if (request.roleId !== undefined) {
      const role = bank.roles.find((candidate) => candidate.id === request.roleId);
      if (!role) {
        const missing: Plan = { found: false, roles };
        return missing;
      }
      target = { kind: 'role', role };
    }
    const read = readImport(request.text);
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
    const tree = bankTree(bank.roles, bank.projects, bank.facts);
    const preview = previewImport(read.block, tree, target, bank);
    const ticks = defaultTicks(preview);
    const steps = importSteps(preview, ticks, base);
    const planned: Plan = {
      found: true,
      body: {
        dryRun: request.dryRun,
        roles,
        home: preview.home ? { id: preview.home.id, employer: preview.home.employer } : null,
        ignored: preview.ignored,
        items: reportOf(preview, ticks, steps, request.dryRun),
      },
      steps,
    };
    return planned;
  });
}

/** Runs each step through the server half of its add command, as the actor, in `db`. */
function writeSteps(
  db: DrizzleDatabase,
  actor: Actor,
  steps: ReadonlyArray<ImportStep>,
  at: string,
) {
  return Effect.gen(function* () {
    const context = { db, actor };
    const changes: Array<Change> = [];
    for (const step of steps) {
      switch (step.kind) {
        case 'role': {
          changes.push(...(yield* addRoleServer.run({ ...step.input, at }, context)));
          break;
        }
        case 'project': {
          changes.push(...(yield* addProjectServer.run({ ...step.input, at }, context)));
          break;
        }
        case 'fact': {
          changes.push(...(yield* addFactServer.run({ ...step.input, at }, context)));
          break;
        }
        case 'technology': {
          changes.push(...(yield* addTechnologyServer.run({ ...step.input, at }, context)));
          break;
        }
        case 'education': {
          changes.push(...(yield* addEducationServer.run({ ...step.input, at }, context)));
          break;
        }
        case 'certification': {
          changes.push(...(yield* addCertificationServer.run({ ...step.input, at }, context)));
          break;
        }
      }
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
    const read = yield* planImport(yield* Database, organizationId, request, ids.base);
    if (!read.found) {
      return { found: false, roles: read.roles } satisfies BankImportResult;
    }
    if (request.dryRun || read.steps.length === 0) {
      return { found: true, body: read.body } satisfies BankImportResult;
    }
    // The plan that the transaction wrote, on the bank as it was then.
    const outcome: { plan: Plan } = { plan: read };
    yield* commitAsSystem(organizationId, `bank/import:${ids.base}`, (tx) =>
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
