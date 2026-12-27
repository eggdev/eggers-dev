/**
 * The application rules that companies publish, as a small table, each with
 * its source page, and company-key normalization. Nothing here guesses a rule
 * a company did not publish.
 */

/** One published rule of a company. `limit` counts applications in a rolling window; `active` counts open ones. */
type CompanyRule = {
  /** The company's names, lower case, as the owner or a board writes them. */
  readonly names: ReadonlyArray<string>;
  readonly company: string;
  readonly text: string;
  /** The page of the `big-org-recruiter` skill that states it. */
  readonly source: string;
  readonly limit?: { readonly most: number; readonly days: number };
  readonly active?: number;
};

export const companyRules: ReadonlyArray<CompanyRule> = [
  {
    names: ['google', 'google llc'],
    company: 'Google',
    text: 'Google takes at most 3 applications from one person in 30 days, and asks you to wait at least a year before you apply again for the same type of role.',
    source: 'google/how-we-hire',
    limit: { most: 3, days: 30 },
  },
  {
    names: ['amazon', 'amazon.com', 'amazon web services', 'aws'],
    company: 'Amazon',
    text: 'Amazon lets you be considered for up to 10 roles at a time, and asks you to wait 6 months to take its online assessment again.',
    source: 'amazon/faq-application, amazon/sde-ii-oa-prep',
    active: 10,
  },
];

/**
 * A company name for comparing: lower case, with no legal suffix, and the
 * company of a rule for each of its names, so AWS counts as Amazon.
 */
export function companyKeyOf(name: string): string {
  const key = name
    .toLowerCase()
    .replaceAll(/\s+/gu, ' ')
    .trim()
    .replace(/,?\s+(?:inc|llc|ltd|limited|corp|corporation|co|gmbh|plc)\.?$/u, '');
  return companyRules.find((rule) => rule.names.includes(key))?.names[0] ?? key;
}
