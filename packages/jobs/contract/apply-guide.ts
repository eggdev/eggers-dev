import * as Applications from '@repo/jobs/contract/applications';
import * as Boards from '@repo/jobs/contract/boards';
import * as CompanyRules from '@repo/jobs/contract/company-rules';
import { jobsServerGroup } from '@repo/jobs/contract/server-group';
import * as Command from '@repo/sync/contract/command';
import * as Fields from '@repo/sync/contract/fields';
import { job } from '@repo/sync/contract/job';
import * as RecordModule from '@repo/sync/contract/record';
import type { RowOf } from '@repo/sync/contract/record';

/**
 * Per-company application instructions extracted deterministically from a
 * company's own careers page and/or its ATS job postings. Many startups mirror
 * roles onto Ashby/Greenhouse/Lever while asking candidates on their own
 * `/careers` page to email a specific address, include a cover letter or
 * portfolio, or fill out a custom form.
 */

export const applyChannels = ['ats', 'email', 'form', 'custom'] as const;
export type ApplyChannel = (typeof applyChannels)[number];

export const applyArtifacts = [
  'resume',
  'cover-letter',
  'portfolio',
  'github',
  'work-sample',
  'video',
  'essay',
  'subject-line',
] as const;
export type ApplyArtifact = (typeof applyArtifacts)[number];

export const applyArtifactLabels: globalThis.Record<ApplyArtifact, string> = {
  resume: 'Resume / CV',
  'cover-letter': 'Cover letter',
  portfolio: 'Portfolio',
  github: 'GitHub',
  'work-sample': 'Work sample',
  video: 'Video / Loom',
  essay: 'Essay / short answer',
  'subject-line': 'Exact role in subject',
};

export const applyGuideLimits = {
  company: 120,
  url: 500,
  email: 200,
  subjectHint: 200,
  snippet: 420,
  problem: 120,
} as const;

export const companyApplyGuideRecord = RecordModule.record('CompanyApplyGuide', {
  fields: {
    /** Normalized company key (`companyKeyOf(company)`). */
    id: 'string',
    company: Fields.text({ max: applyGuideLimits.company }),
    careersUrl: Fields.text({ max: applyGuideLimits.url }),
    channel: Fields.oneOf(...applyChannels),
    email: Fields.text({ max: applyGuideLimits.email }),
    subjectHint: Fields.text({ max: applyGuideLimits.subjectHint }),
    externalUrl: Fields.text({ max: applyGuideLimits.url }),
    artifacts: Fields.list(Fields.oneOf(...applyArtifacts)),
    snippet: Fields.text({ max: applyGuideLimits.snippet }),
    overridesAts: 'boolean',
    lastCheckedAt: 'string',
    lastProblem: Fields.text({ max: applyGuideLimits.problem }),
    updatedAt: 'string',
  },
  groups: [jobsServerGroup.ofScope],
});
export type CompanyApplyGuide = RowOf<typeof companyApplyGuideRecord>;

/** Merged application instructions shown for one specific job listing. */
export type ApplyGuide = {
  readonly companyKey: string;
  readonly channel: ApplyChannel;
  readonly email: string;
  readonly subjectHint: string;
  readonly externalUrl: string;
  readonly artifacts: ReadonlyArray<ApplyArtifact>;
  readonly snippet: string;
  readonly sourceUrl: string;
  readonly source: 'careers-page' | 'posting' | 'none';
  readonly overridesAts: boolean;
  readonly lastCheckedAt: string;
  readonly lastProblem: string;
};

export const checkCompanyApply = Command.command('jobs/check-company-apply', {
  input: {
    company: Fields.text({ max: applyGuideLimits.company }),
    careersUrl: Fields.optional(Fields.text({ max: applyGuideLimits.url })),
    jobUrl: Fields.optional(Fields.text({ max: applyGuideLimits.url })),
    force: Fields.optional('boolean'),
    at: 'now',
  },
  waits: 'server',
  access: 'organization',
  refuses: ['invalid-value'],
});

export const checkApplyGuideJob = job('jobs/check-apply-guide', {
  payload: {
    company: Fields.text({ max: applyGuideLimits.company }),
    careersUrl: Fields.optional(Fields.text({ max: applyGuideLimits.url })),
    jobUrl: Fields.optional(Fields.text({ max: applyGuideLimits.url })),
    force: Fields.optional('boolean'),
  },
});

const artifactPatterns: ReadonlyArray<readonly [ApplyArtifact, RegExp]> = [
  ['resume', /\b(?:resume|cv|curriculum vitae)\b/iu],
  ['cover-letter', /\bcover\s+letter\b/iu],
  ['portfolio', /\bportfolio\b/iu],
  ['github', /\bgithub\b/iu],
  ['work-sample', /\b(?:work|code|writing)\s+sample\b/iu],
  ['video', /\b(?:loom|video\s+(?:intro|introduction|message|pitch)|short\s+video)\b/iu],
  ['essay', /\b(?:short\s+answer|written\s+response|essay|why\s+you\s+want\s+to\s+work)\b/iu],
  [
    'subject-line',
    /\b(?:role|title|position)\b[^.\n]{0,40}\bsubject\b|\bsubject\s*(?:line)?\b[^.\n]{0,40}\b(?:role|title|position)\b/iu,
  ],
];

const formHostRe =
  /^https?:\/\/(?:[\w-]+\.)?(?:typeform\.com|tally\.so|airtable\.com|docs\.google\.com\/forms|forms\.gle|notion\.site)\b/iu;

const applyHeadingRe =
  /(?:^|\n)[ \t]*(?:#{1,4}[ \t]*)?(?:how\s+to\s+apply|to\s+apply|application\s+instructions|applying\s+to\b)[^\n]*(?:\n|$)/iu;

const recruitingEmailRe = /\b([a-z0-9._%+-]+@(?:[a-z0-9-]+\.)+[a-z]{2,})\b/giu;
const mailtoRe = /mailto:([a-z0-9._%+-]+@(?:[a-z0-9-]+\.)+[a-z]{2,})(?:\?([^"'<> \n\r\t]+))?/giu;
const urlRe = /https?:\/\/[^\s"'<>()]+/giu;
const recruitingLocalPartRe =
  /^(?:recruiting|recruiters?|careers?|jobs?|hiring|talent|people|apply|team|founders?|hello)$/iu;

/** Cleanly clips plain text to `max` characters at a word boundary. */
export function clipGuideText(raw: string, max: number): string {
  const tidy = raw
    .replaceAll('\r\n', '\n')
    .replaceAll('\r', '\n')
    .split('\n')
    .map((line) => line.replaceAll(/[ \t\f\v]+/gu, ' ').trim())
    .filter(Boolean)
    .join('\n')
    .trim();
  if (tidy.length <= max) {
    return tidy;
  }
  const slice = tidy.slice(0, max - 1);
  const space = slice.lastIndexOf(' ');
  return `${(space > max * 0.7 ? slice.slice(0, space) : slice).trimEnd()}…`;
}

export function isExternalApplyFormUrl(url: string): boolean {
  const clean = url.trim();
  return (
    clean.length <= applyGuideLimits.url && Boards.isWebAddress(clean) && formHostRe.test(clean)
  );
}

/** Extracts required application artifacts mentioned in an apply section or instruction text. */
export function extractArtifacts(raw: string): ReadonlyArray<ApplyArtifact> {
  return artifactPatterns.filter(([, pattern]) => pattern.test(raw)).map(([artifact]) => artifact);
}

/** Finds the `"How to apply"` / `"To apply"` block in plain text, if any. */
export function extractApplySnippet(raw: string): string {
  const match = applyHeadingRe.exec(raw);
  if (!match) {
    return '';
  }
  return clipGuideText(raw.slice(match.index, match.index + 520), applyGuideLimits.snippet);
}

export function subjectFromQuery(query: string | undefined): string {
  if (!query) {
    return '';
  }
  const match = /(?:^|&)subject=([^&]+)/iu.exec(query);
  if (!match?.[1]) {
    return '';
  }
  try {
    return decodeURIComponent(match[1].replaceAll('+', ' '))
      .trim()
      .slice(0, applyGuideLimits.subjectHint);
  } catch {
    // A malformed mailto subject cannot supply a subject hint.
    return '';
  }
}

/** Extracts recruiting emails and subject hints from plain text or raw `mailto:` URIs. */
export function extractEmailInstruction(
  raw: string,
  snippet: string,
): { readonly email: string; readonly subjectHint: string } {
  const subjects = new Set<string>();
  let email = '';
  for (const match of raw.matchAll(mailtoRe)) {
    const candidate = (match[1] ?? '').trim().toLowerCase();
    if (Applications.emailProblem(candidate) === undefined) {
      if (!email) {
        email = candidate;
      }
      const subject = subjectFromQuery(match[2]);
      if (subject && candidate === email) {
        subjects.add(subject);
      }
    }
  }
  if (!email) {
    const scope = snippet || raw;
    for (const match of scope.matchAll(recruitingEmailRe)) {
      const candidate = (match[1] ?? '').trim().toLowerCase();
      if (Applications.emailProblem(candidate) !== undefined) {
        continue;
      }
      const local = candidate.split('@')[0] ?? '';
      if (snippet || recruitingLocalPartRe.test(local)) {
        email = candidate;
        break;
      }
    }
  }
  let subjectHint = [...subjects][0] ?? '';
  if (subjects.size > 1 || (!subjectHint && /\bsubject\b/iu.test(snippet))) {
    subjectHint = 'Exact role title in subject';
  }
  return { email, subjectHint };
}

function extractFormUrl(raw: string): string {
  for (const match of raw.matchAll(urlRe)) {
    const clean = (match[0] ?? '').replace(/[.,;:]+$/u, '');
    if (isExternalApplyFormUrl(clean)) {
      return clean;
    }
  }
  return '';
}

function channelOf(email: string, externalUrl: string): ApplyChannel {
  if (email) {
    return 'email';
  }
  return externalUrl ? 'form' : 'ats';
}

/** Deterministically extracts application instructions from plain posting or careers-page text. */
export function extractApplyGuideFromText(
  raw: string,
  sourceUrl: string,
  source: 'careers-page' | 'posting' = 'posting',
): Omit<ApplyGuide, 'companyKey' | 'lastCheckedAt' | 'lastProblem'> {
  const snippet = extractApplySnippet(raw);
  const { email, subjectHint } = extractEmailInstruction(raw, snippet);
  const externalUrl = extractFormUrl(snippet || raw);
  const artifactScope = snippet || (email ? raw : '');
  const channel = channelOf(email, externalUrl);
  return {
    channel,
    email,
    subjectHint,
    externalUrl,
    artifacts: extractArtifacts(artifactScope),
    snippet,
    sourceUrl: Boards.isWebAddress(sourceUrl) ? sourceUrl.slice(0, applyGuideLimits.url) : '',
    source,
    overridesAts: channel !== 'ats',
  };
}

function hasGuideData(guide: {
  readonly channel: ApplyChannel;
  readonly artifacts: ReadonlyArray<ApplyArtifact>;
  readonly snippet: string;
}): boolean {
  return guide.channel !== 'ats' || guide.artifacts.length > 0 || guide.snippet !== '';
}

function pickField(preferPrimary: boolean, primary: string, fallback: string): string {
  return preferPrimary ? primary || fallback : fallback || primary;
}

/**
 * Merges a company's cached careers-page guide with one job posting's own text.
 * The company's careers page wins for channel/email/form/overridesAts so older
 * mirrored ATS postings (which omit email instructions) still route correctly.
 */
export function effectiveApplyGuide(
  company: string,
  postingText: string,
  postingUrl: string,
  cached: CompanyApplyGuide | null | undefined,
): ApplyGuide {
  const companyKey = CompanyRules.companyKeyOf(company);
  const postingGuide = extractApplyGuideFromText(postingText, postingUrl, 'posting');
  if (!cached || !hasGuideData(cached)) {
    return {
      ...postingGuide,
      companyKey,
      source: hasGuideData(postingGuide) ? 'posting' : 'none',
      lastCheckedAt: cached?.lastCheckedAt ?? '',
      lastProblem: cached?.lastProblem ?? '',
    };
  }
  const careersWins = cached.channel !== 'ats' || !hasGuideData(postingGuide);
  return {
    companyKey,
    channel: careersWins ? cached.channel : postingGuide.channel,
    email: careersWins ? cached.email : postingGuide.email || cached.email,
    subjectHint: cached.subjectHint || postingGuide.subjectHint,
    externalUrl: careersWins ? cached.externalUrl : postingGuide.externalUrl || cached.externalUrl,
    artifacts: [...new Set([...cached.artifacts, ...postingGuide.artifacts])],
    snippet: pickField(careersWins, cached.snippet, postingGuide.snippet),
    sourceUrl: careersWins
      ? cached.careersUrl || postingGuide.sourceUrl
      : postingGuide.sourceUrl || cached.careersUrl,
    source: careersWins ? 'careers-page' : 'posting',
    overridesAts: cached.overridesAts || postingGuide.overridesAts,
    lastCheckedAt: cached.lastCheckedAt,
    lastProblem: cached.lastProblem,
  };
}

/** Builds a safe `mailto:` draft URL pre-filled with the role title in the subject line. */
export function buildMailtoHref(
  guide: Pick<ApplyGuide, 'channel' | 'email'>,
  jobTitle: string,
): string | undefined {
  if (
    guide.channel !== 'email' ||
    !guide.email ||
    Applications.emailProblem(guide.email) !== undefined
  ) {
    return undefined;
  }
  const subject = jobTitle.trim();
  return subject
    ? `mailto:${guide.email}?subject=${encodeURIComponent(subject)}`
    : `mailto:${guide.email}`;
}

/** Whether a cached company guide is still fresh (checked within the last 7 days). */
export function isApplyGuideFresh(
  cached: Pick<CompanyApplyGuide, 'lastCheckedAt'> | null | undefined,
  nowMs: number,
  maxAgeMs = 7 * 24 * 60 * 60 * 1000,
): boolean {
  const checked = Date.parse(cached?.lastCheckedAt ?? '');
  return Number.isFinite(checked) && nowMs - checked < maxAgeMs;
}
