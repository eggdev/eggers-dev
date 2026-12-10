import type { Role } from '@repo/bank/contract/bank';

/** The dates, the title and the employer of a role as a resume prints them, from its bank record. */

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A bank month such as 2021-03 as "Mar 2021". Any other text stays as it is. */
function monthLabel(value: string): string {
  const [, year, month] = /^(\d{4})-(\d{2})$/u.exec(value) ?? [];
  const name = months[Number(month) - 1];
  return year && name ? `${name} ${year}` : value;
}

/** Dates as "Mar 2021 – Jun 2024", or "Mar 2021 – Present" with no end, or "Jun 2018" with only an end. */
export function datesOf(dates: { readonly start: string; readonly end: string }): string {
  if (!dates.start) {
    return dates.end ? monthLabel(dates.end) : '';
  }
  return `${monthLabel(dates.start)} – ${dates.end ? monthLabel(dates.end) : 'Present'}`;
}

/**
 * The title of a role on a resume: the industry-standard title, which
 * Microsoft's parser matches on (its transparency page), with the employer's
 * own title after it where the two differ, such as "Senior Software Engineer
 * (Member of Technical Staff)". A role with no standard title shows its own.
 */
export function roleTitle(role: Role): string {
  const own = role.title.trim();
  const standard = (role.standardTitle ?? '').trim();
  if (!standard) {
    return own || 'Untitled role';
  }
  return own && own.toLowerCase() !== standard.toLowerCase() ? `${standard} (${own})` : standard;
}

/**
 * The employer of a role on a resume. A legal name that holds the employer,
 * such as "Acme, Inc." for Acme, stands alone. One that differs, such as the
 * parent that bought the employer, follows it, as in "OpenSlate
 * (DoubleVerify)", so the name the owner worked under stays. Else the one
 * that is set.
 */
function employerOf(role: Role): string {
  const employer = role.employer.trim();
  const legal = (role.legalName ?? '').trim();
  if (employer && legal && !legal.toLowerCase().includes(employer.toLowerCase())) {
    return `${employer} (${legal})`;
  }
  return legal || employer;
}

/** The second line of a role: its employer (see `employerOf`), then the place and the dates. */
export function roleDetail(role: Role): string {
  return [employerOf(role), (role.location ?? '').trim(), datesOf(role)]
    .filter(Boolean)
    .join(' | ');
}
