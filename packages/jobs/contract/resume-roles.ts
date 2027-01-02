import type { Role } from '@repo/bank/contract/bank';
import type { Profile } from '@repo/profile/contract/profile';

/** The dates, the title and the employer of a role as a resume prints them, from its bank record. */

const emphasis = { primary: 0, '': 1, concurrent: 2, early: 3, omit: 4 } as const;

// A blank end means Present only if the start is known. Undated work goes last.
const current = (role: Role) => Number(Boolean(role.start && !role.end));

/** Shared by the writer, the workbench and every export. Marks only break date ties. */
export function newestFirst(a: Role, b: Role): number {
  return (
    current(b) - current(a) ||
    b.end.localeCompare(a.end) ||
    b.start.localeCompare(a.start) ||
    emphasis[a.resumeRole ?? ''] - emphasis[b.resumeRole ?? ''] ||
    b.createdAt.localeCompare(a.createdAt) ||
    a.id.localeCompare(b.id)
  );
}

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
export function employerOf(role: Role): string {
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

/** A web address without its scheme and `www.`, as a resume prints it. */
export const shortUrl = (url: string) =>
  url
    .trim()
    .replace(/^https?:\/\//u, '')
    .replace(/^www\./u, '');

/**
 * A phone number as a resume prints it: ten plain digits as a US number,
 * such as "(914) 907-3990". Any other text, such as a number written with its
 * own marks or an international one, stays as typed.
 */
function phoneText(phone: string): string {
  const [, area, exchange, line] = /^(\d{3})(\d{3})(\d{4})$/u.exec(phone.trim()) ?? [];
  return area && exchange && line ? `(${area}) ${exchange}-${line}` : phone;
}

/** A contact item for structured exports such as Resumx Markdown. */
export type ResumeContactItem = {
  readonly kind: 'email' | 'phone' | 'place' | 'link';
  readonly label: string;
  readonly href?: string;
};

/** Normalizes a phone string into a `tel:` target when it has digits, preserving a leading `+` and dropping extensions. */
function telHref(phone: string): string | undefined {
  const trimmed = phone.trim();
  const base = trimmed.replace(/\s*(?:ext\.?|x)\s*\d.*$/iu, '');
  const digits = base.replaceAll(/[^\d]/gu, '');
  if (!digits) {
    return undefined;
  }
  return `tel:${trimmed.startsWith('+') ? '+' : ''}${digits}`;
}

/** Normalizes a web link into an http(s) URL for Markdown exports, or undefined if unsafe/empty. */
export function webHref(url: string): string | undefined {
  const trimmed = url.trim();
  if (!trimmed) {
    return undefined;
  }
  const hasHostPort = /^[a-z\d.-]+:\d+(?:[/?#]|$)/iu.test(trimmed);
  const hasScheme = !hasHostPort && /^[a-z][a-z\d+.-]*:/iu.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : undefined;
  } catch {
    return undefined;
  }
}

/** Encodes URI-reserved characters (`?`, `#`, spaces) in an email address for `mailto:` links. */
function mailtoHref(email: string): string {
  return `mailto:${encodeURIComponent(email).replaceAll('%40', '@')}`;
}

/** The name and the contact details from the profile: email, phone, place, then each link. */
export function headerOf(
  profile: Pick<Profile, 'name' | 'email' | 'phone' | 'place' | 'links'> | undefined,
) {
  const contactItems: ResumeContactItem[] = [];
  const email = (profile?.email ?? '').trim();
  if (email) {
    contactItems.push({ kind: 'email', label: email, href: mailtoHref(email) });
  }
  const rawPhone = (profile?.phone ?? '').trim();
  if (rawPhone) {
    const label = phoneText(rawPhone).trim();
    const href = telHref(rawPhone);
    contactItems.push(href ? { kind: 'phone', label, href } : { kind: 'phone', label });
  }
  const place = (profile?.place ?? '').trim();
  if (place) {
    contactItems.push({ kind: 'place', label: place });
  }
  for (const link of profile?.links ?? []) {
    const label = shortUrl(link.url);
    if (!label) {
      continue;
    }
    const href = webHref(link.url);
    contactItems.push(href ? { kind: 'link', label, href } : { kind: 'link', label });
  }
  const contact = contactItems.map((item) => item.label);
  return { name: profile?.name.trim() ?? '', contact, contactItems };
}
