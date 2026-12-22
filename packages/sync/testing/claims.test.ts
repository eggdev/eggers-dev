import { expect, spyOn, test } from 'bun:test';

import * as Command from '@repo/sync/contract/command';
import * as Define from '@repo/sync/contract/define';
import * as Fields from '@repo/sync/contract/fields';
import { proveClaims } from '@repo/sync/testing/claims';
import * as PoolState from '@repo/sync/testing/pool-state';

const card = PoolState.testModel('Card', { id: 'string', title: Fields.text({ max: 20, min: 1 }) });

const rename = Command.command('cards/rename', {
  input: { id: 'string', title: Fields.text({ max: 20, min: 1 }) },
  waits: 'local',
  access: 'organization',
  refuses: [],
});

/** A contract of one `cards/rename` command, with the local change given. */
function cards(
  change: Parameters<typeof Command.localChange<'cards/rename', typeof rename.input>>[1],
) {
  return {
    contract: Define.defineContract('cards', { records: [card], commands: [rename], loads: [] }),
    localChanges: [Command.localChange(rename, change)],
  };
}

const keeps = cards((draft, input) => {
  const current = draft.get(card, input.id);
  if (current) {
    draft.put(card, { ...current, title: input.title });
  }
});

test('a contract whose commands keep their claims passes, and says what it checked', () => {
  // The test names its seed, so a person who sets CLAIMS_SEED gets the same result.
  const report = proveClaims(keeps, { seed: 532 });
  expect(report.seed).toBe(532);
  expect(report.checked).toEqual([
    'cards/rename: a valid input is taken (40 runs)',
    'cards/rename: limits of each input field (6 inputs)',
  ]);
  expect(report.unchecked).toContain(
    'cards/rename: access, because only the server decides who may run it',
  );
});

/** A contract whose local change throws on each run, so each seed fails with its own first input. */
const throwsAlways = cards(() => {
  throw new Error('the local change broke');
});

/** The proof of `throwsAlways` with seed 7. */
const runSeven = () => proveClaims(throwsAlways, { seed: 7 });

/** The error of the proof of `throwsAlways` with a seed. */
function failureWith(seed: number): string {
  try {
    proveClaims(throwsAlways, { seed });
    return '';
  } catch (error) {
    return String(error);
  }
}

test('a failure names the seed and the input, and the line to run it again', () => {
  expect(runSeven).toThrow('The contract cards breaks its claims (seed 7).');
  expect(runSeven).toThrow(/Input: \{"id":"k\d"/u);
  expect(runSeven).toThrow('Run the same inputs again with CLAIMS_SEED=7.');
});

test('the same seed makes the same inputs, so a failure repeats', () => {
  expect(failureWith(3)).toContain('valid input, run 1');
  expect(failureWith(3)).toBe(failureWith(3));
  expect(failureWith(3)).not.toBe(failureWith(4));
});

test('a command for which no valid input can be made fails loudly', () => {
  const pick = Command.command('cards/pick', {
    input: { status: Fields.oneOf() },
    waits: 'server',
    access: 'organization',
    refuses: [],
  });
  const contract = Define.defineContract('cards', { records: [card], commands: [pick], loads: [] });
  const run = () => proveClaims({ contract, localChanges: [] }, { seed: 532 });
  expect(run).toThrow(
    'valid input, run 0: the proof can make no valid input: `oneOf` names no value.\n',
  );
  expect(run).not.toThrow('..');
});

test('the seed comes from CLAIMS_SEED when the test names none', () => {
  const saved = process.env['CLAIMS_SEED'];
  process.env['CLAIMS_SEED'] = '9';
  try {
    expect(proveClaims(keeps).seed).toBe(9);
    expect(proveClaims(keeps, { seed: 4 }).seed).toBe(4);
  } finally {
    if (saved === undefined) {
      delete process.env['CLAIMS_SEED'];
    } else {
      process.env['CLAIMS_SEED'] = saved;
    }
  }
});

/** Runs `body` with `CLAIMS_RUNS` set to `value`, and puts the old value back. */
function withRuns(value: string, body: () => void) {
  const saved = process.env['CLAIMS_RUNS'];
  process.env['CLAIMS_RUNS'] = value;
  try {
    body();
  } finally {
    if (saved === undefined) {
      delete process.env['CLAIMS_RUNS'];
    } else {
      process.env['CLAIMS_RUNS'] = saved;
    }
  }
}

test('the run count comes from CLAIMS_RUNS when the test names none, and the proof says what it used', () => {
  const said = spyOn(console, 'log').mockImplementation(() => {});
  try {
    withRuns('7', () => {
      expect(proveClaims(keeps, { seed: 532 }).checked).toContain(
        'cards/rename: a valid input is taken (7 runs)',
      );
      expect(proveClaims(keeps, { seed: 532, runs: 3 }).checked).toContain(
        'cards/rename: a valid input is taken (3 runs)',
      );
    });
    // The option of the call wins, and the line shows it, so the nightly hunt sees that its count was not used.
    expect(said.mock.calls.map(([line]) => line)).toEqual([
      'The contract cards was proved with seed 532 and 7 runs of each command.',
      'The contract cards was proved with seed 532 and 3 runs of each command.',
    ]);
    said.mockClear();
    proveClaims(keeps, { seed: 532 });
    expect(said).not.toHaveBeenCalled();
  } finally {
    said.mockRestore();
  }
});

test('a CLAIMS_RUNS that is not a whole number from 1 to the limit is refused', () => {
  for (const value of ['0', '-4', '2.5', 'many', '1000001', '9007199254740991']) {
    withRuns(value, () => {
      expect(() => proveClaims(keeps, { seed: 532 })).toThrow(
        `CLAIMS_RUNS is "${value}". Set it to a whole number from 1 to 1000000`,
      );
    });
  }
});

test('the line to run a failure again names CLAIMS_RUNS when the count is not the default', () => {
  withRuns('5', () => {
    expect(() => proveClaims(throwsAlways, { seed: 7 })).toThrow(
      'Run the same inputs again with CLAIMS_SEED=7 CLAIMS_RUNS=5.',
    );
  });
});

test('a local change that throws fails the claim of its run, with the input, and not as no valid input', () => {
  const throws = cards((draft, input) => {
    if (draft.get(card, input.id)) {
      throw new Error('the local change broke');
    }
  });
  const run = () => proveClaims(throws, { seed: 532 });
  expect(run).toThrow(/ run \d+: the run threw an error: [^\n]*the local change broke/u);
  expect(run).toThrow(/Input: \{"id":"k\d"/u);
  expect(run).not.toThrow('no valid input');
});
