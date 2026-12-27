import type { Role } from '@repo/bank/contract/bank';
import * as RoleKind from '@repo/bank/contract/role-kind';
import type { GapType, LevelVerdict } from '@repo/jobs/contract/fit-checks';
import * as Places from '@repo/jobs/contract/places';
import type { JobRow } from '@repo/jobs/repo/rows-jobs';

/**
 * The level check and the title check of a fit rating, with no model. The
 * posting's level comes from its title words, the years it asks for and its
 * scope words. The bank's level comes from its role titles and the months of
 * its roles. A level apart is a gap of mismatched experience: examples must
 * match the level the owner seeks (big-org-recruiter:
 * `amazon/transcript-bar-raiser-florian`, `amazon/sde-iii-interview-prep`).
 * A posting title that no role of the bank resembles is a missing title, as
 * Microsoft's recruiters see it (big-org-recruiter: `microsoft/transparency`).
 * Each reason holds only the posting's own numbers and the bank's own titles
 * and months. A side role is the owner's own project, not a job: its title,
 * such as "Creator", and its months say nothing of a level, so both checks
 * read the jobs only. Its facts still count as evidence in the rating.
 */

/** The jobs of the bank: each role but the side roles. */
const jobsOf = (roles: ReadonlyArray<Role>) => roles.filter((role) => !RoleKind.isSideRole(role));

/** The levels, low to high. */
const levelNames = ['Intern', 'Junior', 'Mid', 'Senior', 'Staff', 'Principal', 'Director'] as const;
/** A level, as an index of `levelNames`. */
type Level = number;

/** The words of a title for each level, the highest first, so "Senior Staff" reads as Staff. */
const titleLevels: ReadonlyArray<readonly [RegExp, Level]> = [
  [/\b(?:vp|vice president|head of|director|cto|chief)\b/iu, 6],
  [/\b(?:principal|distinguished|fellow|architect)\b/iu, 5],
  [/\b(?:staff|lead|manager)\b/iu, 4],
  [/\b(?:senior|sr\.?|iii)\b/iu, 3],
  [/\b(?:mid[- ]level|intermediate|ii)\b/iu, 2],
  [/\b(?:junior|jr\.?|entry[- ]level|graduate|associate|new grad|i)\b/iu, 1],
  [/\b(?:intern|internship|apprentice)\b/iu, 0],
];

/** The level a title names, if it names one. */
function levelOfTitle(title: string): Level | undefined {
  return titleLevels.find(([words]) => words.test(title))?.[1];
}

/** The level that a number of years of experience reads as. */
function levelOfYears(years: number): Level {
  if (years < 2) {
    return 1;
  }
  if (years < 5) {
    return 2;
  }
  if (years < 8) {
    return 3;
  }
  return years < 11 ? 4 : 5;
}

/** The most years of experience a posting asks for, such as 5 from "5+ years of experience". */
function yearsAsked(posting: string): number | undefined {
  const years = [
    ...posting.matchAll(
      /\b(\d{1,2})\s*\+?\s*(?:-\s*\d{1,2}\s*)?(?:or more\s+)?years?\b[^.\n]{0,60}?\bexperience\b/giu,
    ),
  ]
    .map((match) => Number(match[1]))
    .filter((value) => value > 0 && value <= 30);
  return years.length > 0 ? Math.max(...years) : undefined;
}

/** Scope words that ask for a staff level at least, when the title names none. */
const scopeWords =
  /\b(?:set(?:ting)? (?:the )?technical (?:direction|strategy)|across (?:multiple |many )?(?:teams|organizations)|organi[sz]ation[- ]wide|company[- ]wide|manag(?:e|ing) (?:a team|engineers|managers)|direct reports|people management)\b/iu;

type PostingLevel = { readonly level: Level; readonly years: number | undefined };

/** The level of a posting: its title's, else its years', raised by its scope words. */
function postingLevelOf(job: Pick<JobRow, 'title' | 'posting'>): PostingLevel | undefined {
  const fromTitle = levelOfTitle(job.title);
  const years = yearsAsked(job.posting);
  const fromYears = years === undefined ? undefined : levelOfYears(years);
  const scoped = scopeWords.test(job.posting) ? 4 : undefined;
  const levels = [fromTitle ?? fromYears, fromTitle === undefined ? scoped : undefined].filter(
    (level): level is Level => level !== undefined,
  );
  if (levels.length === 0) {
    return undefined;
  }
  return { level: Math.max(...levels), years };
}

/** The first month of the bank's roles, such as "2019-03", or ''. */
function firstMonth(roles: ReadonlyArray<Role>): string {
  return (
    roles
      .map((role) => role.start)
      .filter((start) => /^\d{4}-\d{2}/u.test(start))
      .toSorted()[0] ?? ''
  );
}

/** The years from a month such as "2019-03" to `now`, whole. */
function yearsSince(month: string, now: Date): number {
  const [year = 0, monthOf = 1] = month.split('-').map(Number);
  return Math.floor(now.getUTCFullYear() - year + (now.getUTCMonth() + 1 - monthOf) / 12);
}

/** Whole years of employment since the owner's earliest job role, excluding side roles. */
export function careerYearsOf(roles: ReadonlyArray<Role>, now: Date): number | undefined {
  const since = firstMonth(jobsOf(roles));
  return since ? Math.max(0, yearsSince(since, now)) : undefined;
}

type BankLevel = { readonly level: Level; readonly title: string; readonly since: string };

/** The level of the bank: its highest titled role, else the years since its first role. */
function bankLevelOf(roles: ReadonlyArray<Role>, now: Date): BankLevel | undefined {
  const titled = roles
    .map((role) => ({ title: role.title.trim(), level: levelOfTitle(role.title) }))
    .filter((role): role is { title: string; level: Level } => role.level !== undefined)
    .toSorted((a, b) => b.level - a.level);
  const since = firstMonth(roles);
  const best = titled[0];
  if (best) {
    return { level: best.level, title: best.title, since };
  }
  return since ? { level: levelOfYears(yearsSince(since, now)), title: '', since } : undefined;
}

export type LevelCheck = {
  readonly verdict: LevelVerdict | '';
  /** The gap that a level apart makes, or '' for a match or no verdict. */
  readonly gap: string;
};

/** What the posting asks, in words: "a Staff level" and its years, as the posting says them. */
function askedWords(asked: PostingLevel): string {
  const years = asked.years === undefined ? '' : ` with ${asked.years}+ years of experience`;
  return `a ${levelNames[asked.level]} level${years}`;
}

/** What the bank shows, in words: its highest title, or the month its roles start. */
function shownWords(bank: BankLevel): string {
  return bank.title
    ? `your highest title in the bank is ${bank.title}`
    : `your roles in the bank start in ${bank.since}`;
}

/**
 * The level check: "under" when the posting asks a level above the bank's,
 * "over" when it asks two or more below, else "match". No verdict when the
 * posting or the jobs of the bank say no level.
 */
export function levelCheckOf(
  job: Pick<JobRow, 'title' | 'posting'>,
  roles: ReadonlyArray<Role>,
  now: Date,
): LevelCheck {
  const asked = postingLevelOf(job);
  const bank = bankLevelOf(jobsOf(roles), now);
  if (!asked || !bank) {
    return { verdict: '', gap: '' };
  }
  if (asked.level > bank.level) {
    return {
      verdict: 'under',
      gap: `The posting asks for ${askedWords(asked)}, and ${shownWords(bank)}. Show work at that level, or aim a level lower.`,
    };
  }
  if (asked.level <= bank.level - 2) {
    return {
      verdict: 'over',
      gap: `The posting reads as ${askedWords(asked)}, and ${shownWords(bank)}. Your examples may read above the role.`,
    };
  }
  return { verdict: 'match', gap: '' };
}

/** Words of a title that name no role: levels, joins and team names after a comma. */
const notRoleWords = new Set([
  'senior',
  'sr',
  'junior',
  'jr',
  'staff',
  'principal',
  'lead',
  'mid',
  'level',
  'entry',
  'intern',
  'associate',
  'head',
  'the',
  'and',
  'for',
  'with',
  'remote',
  'hybrid',
  'contract',
  'full',
  'time',
  'part',
  'iii',
]);

/** Words of the same role family, so a Developer resembles an Engineer. */
const sameRole: ReadonlyArray<ReadonlySet<string>> = [
  new Set(['engineer', 'developer', 'programmer', 'swe', 'engineering']),
  new Set(['manager', 'management', 'lead']),
  new Set(['designer', 'design']),
  new Set(['scientist', 'science', 'researcher']),
  new Set(['analyst', 'analytics']),
];

/** The words of a title that name the role, lower case. */
function roleWordsOf(title: string): ReadonlyArray<string> {
  const head = title.split(/[,(|–—]|\s+-\s+/u)[0] ?? '';
  return head
    .toLowerCase()
    .split(/[^\p{L}\p{N}+#]+/u)
    .filter((word) => word.length > 1 && !notRoleWords.has(word) && !/^i+$/u.test(word));
}

/** Whether a role title holds a word of the posting's title, or one of its family. */
function resembles(roleTitle: string, word: string): boolean {
  const family = sameRole.find((words) => words.has(word)) ?? new Set([word]);
  return [...family].some((member) => Places.containsPhrase(roleTitle, member));
}

/**
 * The gap of a missing title: the posting's title names a role that no role
 * of the bank resembles, word by word, such as a Product Designer for a bank
 * of engineers. '' when one does, or when the bank has no titled job. A side
 * role's title is the owner's part, not a job title, so it never counts.
 */
export function titleGapOf(job: Pick<JobRow, 'title'>, roles: ReadonlyArray<Role>): string {
  const words = roleWordsOf(job.title);
  const titles = jobsOf(roles)
    .map((role) => role.title.trim())
    .filter(Boolean);
  if (words.length === 0 || titles.length === 0) {
    return '';
  }
  const shown = words.some((word) => titles.some((title) => resembles(title, word)));
  return shown
    ? ''
    : `No role in the bank has a title like ${job.title.split(',')[0]?.trim() ?? job.title}. A parser matches titles, so a recruiter may not find you for it.`;
}

/** The gaps that the studio finds itself, with their types, before the model's. */
export function studioGapsOf(
  job: Pick<JobRow, 'title' | 'posting'>,
  roles: ReadonlyArray<Role>,
  now: Date,
): {
  readonly level: LevelVerdict | '';
  readonly gaps: ReadonlyArray<{ text: string; type: GapType }>;
} {
  const level = levelCheckOf(job, roles, now);
  const title = titleGapOf(job, roles);
  return {
    level: level.verdict,
    gaps: [
      ...(title ? [{ text: title, type: 'title' as const }] : []),
      ...(level.gap ? [{ text: level.gap, type: 'experience' as const }] : []),
    ],
  };
}
