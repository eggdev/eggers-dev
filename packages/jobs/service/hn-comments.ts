import type { Workplace } from '@repo/jobs/contract/applications';
import * as Jobs from '@repo/jobs/contract/jobs';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import * as HtmlStealth from '@repo/jobs/service/html-stealth';
import * as HtmlText from '@repo/jobs/service/html-text';

/**
 * A top-level comment of the Hacker News "Who is hiring?" thread, read as a
 * job. The thread asks each post to start with a line of fields split by
 * `|`, such as `Acme | Senior Engineer | Oslo, Norway | REMOTE | Full-time |
 * $150k | acme.example/jobs`. The first field is the company; the others
 * are read by what they hold: a link, a pay, a kind of employment, a remote
 * or office mark, titles, or a place. The rest of the comment is the
 * posting. A line with no `|` gives no fields, and its post is read only
 * when its whole first line holds a title word.
 */

/** One comment as the Algolia Hacker News API gives it. */
export type HnComment = {
  readonly id: string;
  readonly author: string;
  /** The comment as HTML, with entities, as Hacker News writes it. */
  readonly html: string;
  /** The time it was posted, in seconds since the epoch. */
  readonly createdAt: number;
};

/** What a comment says of its job. */
export type HnJob = {
  readonly company: string;
  /** Each title the first line names; empty when it names none. */
  readonly titles: ReadonlyArray<string>;
  readonly place: string;
  readonly remote: boolean;
  readonly workplace: Workplace | '';
  readonly employment: string;
  readonly pay: string;
  /** The first web link of the comment, or ''. */
  readonly url: string;
  /** The first email address of the comment, or ''. */
  readonly email: string;
  /** The first line, as plain text. */
  readonly head: string;
  /** The whole comment, as plain text. */
  readonly text: string;
  /** Stealth HTML or Unicode prompt-injection alerts caught in the comment. */
  readonly stealthAlerts?: ReadonlyArray<PromptAlert>;
};

const roleWords =
  /\b(?:engineers?|engineering|developers?|devs?|designers?|scientists?|managers?|leads?|architects?|sre|devops|founding|head of|directors?|analysts?|researchers?|programmers?|administrators?|consultants?|specialists?|cto|vp|staff|principal|interns?|recruiters?|product|frontend|front-end|backend|back-end|full[- ]?stack|ios|android|mobile|qa|security|writers?|operations|technicians?|hackers?|testers?)\b/iu;
const remoteWord = /\bremote\b/iu;
const notRemote = /\b(?:no|not)\s+remote\b/iu;
const officeWord = /\b(?:on-?site|in[- ]office|in[- ]person)\b/iu;
const hybridWord = /\bhybrid\b/iu;
const payWord = /[$€£¥₹]|\b\d{2,3}\s?k\b|\bequity\b|\bsalary\b|\b(?:usd|eur|gbp|chf|lpa|ctc)\b/iu;
const employmentWord =
  /^(?:full[- ]?time|part[- ]?time|contract(?:or)?|intern(?:ship)?s?|freelance|permanent|temporary|ft|pt)\b/iu;
const visaWord = /\bvisa\b/iu;
/** A field that names no place: a stack of technologies, or years of experience. */
const notPlace =
  /\b(?:react(?: native)?|node(?:js)?|python|typescript|javascript|golang|rust|java|kotlin|swift|ruby|rails|django|aws|gcp|azure|kubernetes|postgres(?:ql)?|sql|tensorflow|pytorch|llms?|rag)\b|\b\d+\+?\s*(?:years?|yrs|yoe)\b/iu;
const linkLike = /^(?:https?:\/\/|www\.)\S+$|^[\w-]+(?:\.[\w-]+)+(?:\/\S*)?$/iu;
const emailLike = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/u;

const line = (text: string, max: number) =>
  HtmlText.plainText(text, max).replaceAll('\n', ' ').trim();

/** The first paragraph of a comment, as plain text: Hacker News starts each next one with `<p>`. */
function headOf(html: string): string {
  const first = html.split(/<p>/iu)[0] ?? '';
  return line(HtmlStealth.extractHtmlWithStealth(first, 600).text, 600);
}

/** The fields of a first line: split at `|`, else at a dash with spaces around it. */
function fieldsOf(head: string): string[] {
  const split = (separator: RegExp) =>
    head
      .split(separator)
      .map((field) => field.replaceAll(/^[\s*]+|[\s*]+$/gu, ''))
      .filter(Boolean);
  const piped = split(/\|/u);
  return piped.length > 1 ? piped : split(/\s[-–—]\s/u);
}

/** The titles of a field, split where it lists several, such as "Senior Engineer, Staff Engineer". */
function titlesOf(field: string): string[] {
  const parts = field
    .split(/,|;|\s\/\s|\s&\s|\sand\s/iu)
    .map((part) => part.trim())
    .filter(Boolean);
  return parts.length > 1 && parts.every((part) => roleWords.test(part)) ? parts : [field];
}

/** A link as a job keeps it: with `https://`, when it has none. */
const webLink = (link: string) => (/^https?:\/\//iu.test(link) ? link : `https://${link}`);

/** The first web link that a comment links to, decoded. */
function firstHref(html: string): string {
  for (const match of html.matchAll(/<a\s[^>]*href="([^"]+)"/giu)) {
    const href = HtmlText.decodeEntities(match[1] ?? '');
    if (/^https?:\/\//iu.test(href)) {
      return href;
    }
  }
  return '';
}

type Kind = 'link' | 'pay' | 'employment' | 'other' | 'workplace' | 'title' | 'place';

/** What one field of a first line holds. */
function kindOf(field: string): Kind {
  if (linkLike.test(field)) {
    return 'link';
  }
  if (payWord.test(field) && !roleWords.test(field)) {
    return 'pay';
  }
  if (employmentWord.test(field)) {
    return 'employment';
  }
  if (visaWord.test(field)) {
    return 'other';
  }
  if (remoteWord.test(field) || officeWord.test(field) || hybridWord.test(field)) {
    return 'workplace';
  }
  if (roleWords.test(field)) {
    return 'title';
  }
  return notPlace.test(field) ? 'other' : 'place';
}

const isRemote = (text: string) => remoteWord.test(text) && !notRemote.test(text);

/** The workplace that a field names: remote first, then hybrid, then on-site. */
function workplaceOf(field: string): Workplace | '' {
  if (isRemote(field)) {
    return 'Remote';
  }
  if (hybridWord.test(field)) {
    return 'Hybrid';
  }
  return officeWord.test(field) ? 'On-site' : '';
}

/** Whether a workplace field also names a place, as "Athens, Greece / REMOTE" does. */
const namesPlace = (field: string) =>
  !/^\W*(?:remote|on-?site|hybrid|in[- ]office)\W*$/iu.test(field);

/** What one comment of the thread says of its job. */
export function hnJobOf(html: string): HnJob {
  const head = headOf(html);
  const fields = fieldsOf(head);
  const [first = '', ...rest] = fields.length > 1 ? fields : [];
  const byKind = new Map<Kind, string[]>();
  for (const field of rest) {
    const kind = kindOf(field);
    byKind.set(kind, [...(byKind.get(kind) ?? []), field]);
  }
  const all = (kind: Kind) => byKind.get(kind) ?? [];
  const firstOf = (kind: Kind) => all(kind)[0] ?? '';
  const workplaces = all('workplace');
  const place = firstOf('place') || workplaces.find(namesPlace) || workplaces.find(isRemote) || '';
  const workplace = workplaces.map(workplaceOf).find(Boolean) ?? (isRemote(place) ? 'Remote' : '');
  const { text, alerts: stealthAlerts } = HtmlStealth.extractHtmlWithStealth(html);
  const link = firstOf('link');
  return {
    company: line(first.replaceAll(/\s*\(yc[^)]*\)/giu, ''), Jobs.jobsLimits.company),
    titles: all('title')
      .flatMap(titlesOf)
      .map((title) => line(title, Jobs.jobsLimits.title)),
    place: line(place, Jobs.jobsLimits.place),
    remote: workplace === 'Remote' || workplaces.some(isRemote),
    workplace,
    employment: line(firstOf('employment'), 60),
    pay: line(firstOf('pay'), 120),
    url: firstHref(html) || (link ? webLink(link) : ''),
    email: emailLike.exec(text)?.[0] ?? '',
    head,
    text,
    ...(stealthAlerts.length > 0 ? { stealthAlerts } : {}),
  };
}

/** The address of a comment on Hacker News. */
export const hnCommentUrl = (id: string) => `https://news.ycombinator.com/item?id=${id}`;
