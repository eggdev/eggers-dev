import type { Job } from '@repo/jobs/contract/jobs';

/**
 * The application rules that companies and job boards publish, as a small
 * table, each with its source page, and the notes they make for one job
 * from the owner's own applications. Nothing here guesses a rule a company
 * did not publish. The screens read it; no server reads it.
 */

const day = 24 * 60 * 60 * 1000;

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

/** Lever's default block of a second application to the same posting (ats-systems: `lever/blocking-repeat-applications`). */
export const leverRepeatMonths = 6;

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

const sameCompany = (a: Job, b: Job) =>
  companyKeyOf(a.company) !== '' && companyKeyOf(a.company) === companyKeyOf(b.company);

const appliedTime = (job: Job) => Date.parse(job.appliedAt ?? '');

/** "1 application" or "3 applications". */
const applicationsWord = (count: number) =>
  count === 1 ? '1 application' : `${count} applications`;

const dayFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

export type CompanyNote = {
  readonly text: string;
  /** True when the note asks the owner to wait or think before applying. */
  readonly warn: boolean;
};

/** The note of a company's own rule, with the owner's count against it. */
function ruleNotes(job: Job, others: ReadonlyArray<Job>, now: number): ReadonlyArray<CompanyNote> {
  const key = companyKeyOf(job.company);
  const rule = companyRules.find((item) => item.names.includes(key));
  if (!rule) {
    return [];
  }
  const notes: Array<CompanyNote> = [{ text: rule.text, warn: false }];
  if (rule.limit) {
    const { most, days } = rule.limit;
    const used = [job, ...others].filter((item) => now - appliedTime(item) < days * day).length;
    if (used > 0) {
      notes.push({
        text: `You sent ${rule.company} ${applicationsWord(used)} in the last ${days} days, so ${Math.max(0, most - used)} of ${most} are left.`,
        warn: used >= most,
      });
    }
  }
  if (rule.active !== undefined) {
    const open = [job, ...others].filter(
      (item) => item.stage === 'Applied' || item.stage === 'Interviewing',
    ).length;
    if (open > 0) {
      notes.push({
        text: `You have ${applicationsWord(open)} open at ${rule.company}, of ${rule.active} at a time.`,
        warn: open >= rule.active,
      });
    }
  }
  return notes;
}

/**
 * The notes of a job: the published rule of its company, with the owner's
 * applications counted against it; the other applications at the same
 * company in the last 30 days; and, for a Lever posting the owner applied
 * to, the day Lever's default block of a second application ends.
 */
export function companyNotesOf(
  job: Job,
  jobs: ReadonlyArray<Job>,
  now: number,
): ReadonlyArray<CompanyNote> {
  const others = jobs.filter((item) => item.id !== job.id && sameCompany(item, job));
  const notes = [...ruleNotes(job, others, now)];
  const recent = others.filter((item) => now - appliedTime(item) < 30 * day).length;
  if (recent > 0 && !companyRules.some((rule) => rule.names.includes(companyKeyOf(job.company)))) {
    notes.push({
      text: `You applied to ${recent === 1 ? '1 other job' : `${recent} other jobs`} at ${job.company.trim()} in the last 30 days.`,
      warn: true,
    });
  }
  const applied = appliedTime(job);
  if (job.postingKey.startsWith('lever:') && !Number.isNaN(applied)) {
    const until = new Date(applied);
    until.setUTCMonth(until.getUTCMonth() + leverRepeatMonths);
    if (until.getTime() > now) {
      notes.push({
        text: `This posting is on Lever, which by default blocks a second application to it for ${leverRepeatMonths} months: until ${dayFormat.format(until)}.`,
        warn: false,
      });
    }
  }
  return notes;
}
