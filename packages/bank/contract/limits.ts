import * as ContractFields from '@repo/sync/contract/fields';

/*
 * The limits and the shared field kinds of the bank's contract. The records
 * and the commands of `bank.ts`, `credentials.ts` and `suggestions.ts` read
 * them, and so do the checks and the screens.
 */

/** The longest value of each text. The fields of the contract, the checks and the screens read them. */
export const bankLimits = {
  employer: 120,
  /** As long as a job's link may be. A stored website is an origin, so it is shorter. */
  website: 500,
  title: 160,
  name: 200,
  part: 4000,
  fact: 500,
  /** The name and the key of a technology, such as "Cloudflare Workers". */
  technology: 60,
  /** The passage of a project's text that names a technology the server found. */
  evidence: 300,
  /** A role's location, such as "Berlin, Germany" or "Remote". */
  location: 120,
  /** A short line of a project's scope, such as "6 engineers" or "2 million monthly users". */
  scope: 160,
  /** The name of a school, a degree, a field of study, or a certification. */
  school: 200,
  degree: 120,
  honors: 300,
  certification: 200,
  issuer: 120,
} as const;

/** A month as the bank stores it: `YYYY-MM`, such as `2024-03`, or '' for none. */
export const monthText = ContractFields.text({ max: 7 });

/** A year as the bank stores it: `YYYY`, or '' for none. */
export const yearText = ContractFields.text({ max: 4 });

/**
 * The "Private" mark of an add of a role, a project, a fact, a school or a
 * certification. `true` writes the record private in the transaction that
 * adds it, so no public read ever sees it. Left out, it starts public.
 */
export const addMark = { private: ContractFields.optional('boolean') };
