import * as Limits from '@repo/bank/contract/limits';
import * as ContractCommand from '@repo/sync/contract/command';
import * as ContractFields from '@repo/sync/contract/fields';
import { job } from '@repo/sync/contract/job';

/*
 * The commands and the job of the technologies of a project. The record,
 * `technologyRecord`, is in `bank.ts`, and `bankContract` there lists these.
 */

const technologyText = ContractFields.text({ max: Limits.bankLimits.technology });

/**
 * Adds a technology that the owner typed to a project, as confirmed. `key`
 * is `technologyOf(name).key`, which the screen and the server both work
 * out. A technology the project holds already, in any state, becomes a
 * confirmed one. The server refuses a key that is not the key of the name.
 */
export const addTechnology = ContractCommand.command('bank/add-technology', {
  input: { projectId: 'string', key: technologyText, name: technologyText, at: 'now' },
  waits: 'local',
  access: 'organization',
  refuses: ['invalid-value'],
});

/** Confirms a suggested technology, so it counts. A confirmed one stays as it is. */
export const confirmTechnology = ContractCommand.command('bank/confirm-technology', {
  input: { id: 'string', at: 'now' },
  waits: 'local',
  access: 'organization',
  refuses: [],
});

/**
 * Dismisses a suggested technology. The bank remembers it, so the server
 * never suggests it again. A confirmed one stays: the owner removes it.
 */
export const dismissTechnology = ContractCommand.command('bank/dismiss-technology', {
  input: { id: 'string', at: 'now' },
  waits: 'local',
  access: 'organization',
  refuses: [],
});

/**
 * Removes a confirmed technology from a project. The bank remembers it as
 * dismissed, so the server does not suggest it again; the owner may add it
 * again by typing it.
 */
export const removeTechnology = ContractCommand.command('bank/remove-technology', {
  input: { id: 'string', at: 'now' },
  waits: 'local',
  access: 'organization',
  refuses: [],
});

/**
 * Finds the technologies in the text and the facts of one project, and
 * writes each new one as a suggestion. A change to the text or the facts
 * asks for it, after a pause, so a run of edits asks once.
 */
export const findTechnologiesJob = job('bank/find-technologies', {
  payload: { projectId: 'string' },
});
