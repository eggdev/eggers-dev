import * as Define from '@repo/sync/contract/define';

/**
 * Checks a list of halves against the declarations of a contract: each job or
 * route that the contract declares needs a half, and each half needs a
 * declaration. A mismatch throws when the list loads, with the fix in the
 * message. `noun` is the singular, such as `job` or `route`.
 */
export function checkHalves(
  contractName: string,
  noun: string,
  declared: ReadonlyArray<string>,
  halves: ReadonlyArray<string>,
): void {
  const { missing, extra } = Define.unmatched(declared, halves);
  if (missing.length || extra.length) {
    throw new Error(
      [
        `The ${noun}s of the contract ${contractName} do not match its declarations.`,
        ...missing.map((name) => `${name} is declared and has no ${noun} in the list. Add it.`),
        ...extra.map((name) => `${name} is not a ${noun} of this contract. Remove it.`),
      ].join(' '),
    );
  }
}

/**
 * Checks the schedules of a package: each one asks for a job that the
 * contract declares. A schedule of another job throws when the list loads.
 */
export function checkScheduled(
  contractName: string,
  declared: ReadonlyArray<string>,
  scheduled: ReadonlyArray<string>,
): void {
  const { extra } = Define.unmatched(declared, scheduled);
  if (extra.length) {
    throw new Error(
      `The contract ${contractName} schedules ${extra.join(', ')}, which it does not declare as a job. Declare the job, and add its code to \`jobs\`.`,
    );
  }
}
