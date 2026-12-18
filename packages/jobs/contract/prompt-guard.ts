import { stripControlBlocks } from '@repo/jobs/contract/prompt-blocks';
import {
  clampPromptAlert,
  extractAvoidTerms,
  extractUnicodeStealth,
  matchPromptRule,
  normalizeForMatch,
  promptAlertKinds,
  promptAlertLimits,
} from '@repo/jobs/contract/prompt-rules';
import type { PromptAlert, PromptAlertKind } from '@repo/jobs/contract/prompt-rules';
import { list, oneOf, optional, shape, text } from '@repo/sync/contract/fields';

const promptAlertField = shape({
  kind: oneOf(...promptAlertKinds),
  quote: text({ max: promptAlertLimits.quote }),
  reason: text({ max: promptAlertLimits.reason }),
  avoidTerms: optional(list(text({ max: promptAlertLimits.avoidTerm }))),
});

/** Additive two-way contract field carried on `Job`. */
export const promptAlertsField = {
  promptAlerts: optional(list(promptAlertField)),
} as const;

export const promptAlertKey = (alert: Pick<PromptAlert, 'kind' | 'quote'>) =>
  `${alert.kind}:${normalizeForMatch(alert.quote).slice(0, 140)}`;

function uniqueTerms(
  lists: ReadonlyArray<ReadonlyArray<string> | null | undefined>,
  maxTerms: number,
): ReadonlyArray<string> {
  const seen = new Set<string>();
  const out: Array<string> = [];
  for (const group of lists) {
    for (const raw of group ?? []) {
      const clean = raw.trim();
      const key = clean.toLowerCase();
      if (clean.length >= 2 && !seen.has(key) && out.length < maxTerms) {
        seen.add(key);
        out.push(clean);
      }
    }
  }
  return out;
}

function appendTermsToKey(
  byKey: Map<string, PromptAlert>,
  key: string,
  terms: ReadonlyArray<string> | null | undefined,
) {
  const held = byKey.get(key);
  if (!held) {
    return;
  }
  const mergedTerms = uniqueTerms([held.avoidTerms, terms], Number.POSITIVE_INFINITY);
  byKey.set(key, {
    ...held,
    ...(mergedTerms.length > 0 ? { avoidTerms: mergedTerms } : {}),
  });
}

const isStealthAlert = (alert: PromptAlert) =>
  alert.kind === 'hidden-html' || alert.kind === 'hidden-unicode';

const shouldKeepAlert = (
  limit: boolean,
  next: PromptAlert,
  stealthCount: number,
  totalSize: number,
) =>
  !limit ||
  next.kind === 'model-detected' ||
  (isStealthAlert(next)
    ? stealthCount < promptAlertLimits.alerts
    : totalSize < promptAlertLimits.alerts);

/** Deduplicates and merges alert lists with optional alert-count bounds while preserving all avoidTerms. */
function collectAlerts(
  limit: boolean,
  groups: ReadonlyArray<ReadonlyArray<PromptAlert> | null | undefined>,
): ReadonlyArray<PromptAlert> {
  const byKey = new Map<string, PromptAlert>();
  let stealthCount = 0;
  let lastStealthKey: string | undefined;
  for (const group of groups) {
    for (const raw of group ?? []) {
      const next = clampPromptAlert(raw);
      if (!next.quote && !next.reason) {
        continue;
      }
      const key = promptAlertKey(next);
      const stealth = isStealthAlert(next);
      if (byKey.has(key)) {
        appendTermsToKey(byKey, key, next.avoidTerms);
        if (stealth) {
          lastStealthKey = key;
        }
      } else if (shouldKeepAlert(limit, next, stealthCount, byKey.size)) {
        byKey.set(key, next);
        if (stealth) {
          stealthCount++;
          lastStealthKey = key;
        }
      } else if (stealth && next.avoidTerms?.length && lastStealthKey !== undefined) {
        appendTermsToKey(byKey, lastStealthKey, next.avoidTerms);
      }
    }
  }
  return [...byKey.values()];
}

/** Deduplicates and merges alert lists, combining all avoidTerms for matching quotes. */
export function mergePromptAlerts(
  ...groups: ReadonlyArray<ReadonlyArray<PromptAlert> | null | undefined>
): ReadonlyArray<PromptAlert> {
  return collectAlerts(true, groups);
}

/** Collects deduplicated trap terms up to UI/contract limit for display cards. */
export const avoidTermsOf = (alerts: ReadonlyArray<PromptAlert>): ReadonlyArray<string> =>
  uniqueTerms(
    alerts.map((alert) => alert.avoidTerms),
    promptAlertLimits.avoidTerms,
  );

/** Collects every unique trap term across all alerts without the 8-item display cap. */
export const allAvoidTermsOf = (alerts: ReadonlyArray<PromptAlert>): ReadonlyArray<string> =>
  uniqueTerms(
    alerts.map((alert) => alert.avoidTerms),
    Number.POSITIVE_INFINITY,
  );

const sentenceEndRe = /(?<=[.!?])\s+/u;

function alertFor(kind: PromptAlertKind, quote: string, reason: string): PromptAlert {
  const terms = extractAvoidTerms(quote, Number.POSITIVE_INFINITY);
  return clampPromptAlert(
    {
      kind,
      quote,
      reason,
      ...(terms.length > 0 ? { avoidTerms: terms } : {}),
    },
    Number.POSITIVE_INFINITY,
  );
}

function scanAndScrubText(
  raw: string,
  extraMatchedQuotes: ReadonlyArray<string> = [],
): {
  readonly scrubbed: string;
  readonly alerts: ReadonlyArray<PromptAlert>;
  readonly hadTrap: boolean;
} {
  const stealth = extractUnicodeStealth(raw, Number.POSITIVE_INFINITY);
  const alerts: Array<PromptAlert> = [...stealth.alerts];
  let hadTrap = stealth.alerts.length > 0;
  const blocked = stripControlBlocks(stealth.cleaned);
  for (const whole of blocked.blocks) {
    hadTrap = true;
    alerts.push(alertFor('override-attempt', whole, 'Used model control delimiters in listing.'));
  }
  const work = blocked.cleaned;
  const linesOut: Array<string> = [];
  for (const line of work.split('\n')) {
    const segments = line.split(sentenceEndRe).filter((s) => s.length > 0);
    const keptSegments: Array<string> = [];
    for (const seg of segments) {
      const segMatch = matchPromptRule(seg);
      const normSeg = normalizeForMatch(seg);
      const quoteHit = extraMatchedQuotes.some(
        (quote) =>
          quote.length >= 12 &&
          (normSeg.includes(quote) || (normSeg.length >= 12 && quote.includes(normSeg))),
      );
      if (segMatch) {
        hadTrap = true;
        alerts.push(alertFor(segMatch.kind, seg, segMatch.reason));
      } else if (quoteHit) {
        hadTrap = true;
      } else {
        keptSegments.push(seg);
      }
    }
    const lineMatch = keptSegments.length === segments.length ? matchPromptRule(line) : null;
    if (lineMatch) {
      hadTrap = true;
      alerts.push(alertFor(lineMatch.kind, line, lineMatch.reason));
      continue;
    }
    const joined = keptSegments.join(' ').trim();
    if (joined !== '' || line.trim() === '') {
      linesOut.push(joined);
    }
  }
  const scrubbed = linesOut
    .join('\n')
    .replaceAll(/\n{3,}/gu, '\n\n')
    .trim();
  return { scrubbed, alerts: collectAlerts(false, [alerts]), hadTrap };
}

export type ListingScan = {
  readonly alerts: ReadonlyArray<PromptAlert>;
  readonly allAlerts: ReadonlyArray<PromptAlert>;
  readonly scrubbedTitle: string;
  readonly scrubbedCompany: string;
  readonly scrubbedDepartment: string;
  readonly scrubbedPlace: string;
  readonly scrubbedPosting: string;
  readonly avoidTerms: ReadonlyArray<string>;
};

type ListingFields = {
  readonly title?: string | null;
  readonly company?: string | null;
  readonly department?: string | null;
  readonly place?: string | null;
  readonly posting?: string | null;
};

const safeField = (
  result: ReturnType<typeof scanAndScrubText>,
  raw: string,
  placeholder: string,
) => (result.hadTrap ? result.scrubbed || placeholder : raw.trim());

/** Scans a listing's title, company, department, place and posting for deterministic prompt-injection signals. */
export function scanListingForInjections(fields: ListingFields): ListingScan {
  const title = scanAndScrubText(fields.title ?? '');
  const company = scanAndScrubText(fields.company ?? '');
  const department = scanAndScrubText(fields.department ?? '');
  const place = scanAndScrubText(fields.place ?? '');
  const posting = scanAndScrubText(fields.posting ?? '');
  const allAlerts = collectAlerts(false, [
    title.alerts,
    company.alerts,
    department.alerts,
    place.alerts,
    posting.alerts,
  ]);
  return {
    alerts: mergePromptAlerts(allAlerts),
    allAlerts,
    scrubbedTitle: safeField(title, fields.title ?? '', 'Untitled role'),
    scrubbedCompany: safeField(company, fields.company ?? '', 'Unnamed company'),
    scrubbedDepartment: department.hadTrap ? department.scrubbed : (fields.department ?? '').trim(),
    scrubbedPlace: place.hadTrap ? place.scrubbed : (fields.place ?? '').trim(),
    scrubbedPosting: posting.scrubbed,
    avoidTerms: allAvoidTermsOf(allAlerts),
  };
}

/** Reconciles stored alerts after ingestion or edits while preserving live stealth findings. */
export function reconcilePromptAlerts(
  existing: ReadonlyArray<PromptAlert> | null | undefined,
  fields: ListingFields,
  incomingStealth?: ReadonlyArray<PromptAlert>,
  postingReplaced = false,
): ReadonlyArray<PromptAlert> {
  const deterministic = scanListingForInjections(fields).alerts;
  const hay = normalizeForMatch(
    `${fields.title ?? ''}\n${fields.company ?? ''}\n${fields.department ?? ''}\n${fields.place ?? ''}\n${fields.posting ?? ''}`,
  );
  const retainedStealth: Array<PromptAlert> = [];
  const retainedModel: Array<PromptAlert> = [];
  for (const alert of existing ?? []) {
    if (alert.kind === 'hidden-html' || alert.kind === 'hidden-unicode') {
      if (incomingStealth === undefined && !postingReplaced) {
        retainedStealth.push(alert);
      }
    } else if (alert.kind === 'model-detected') {
      const q = normalizeForMatch(alert.quote);
      if (q.length >= 12 && hay.includes(q)) {
        retainedModel.push(alert);
      }
    }
  }
  return mergePromptAlerts(incomingStealth, retainedStealth, deterministic, retainedModel);
}

type JobAlertFields = ListingFields & {
  readonly promptAlerts?: ReadonlyArray<PromptAlert> | null;
};

/** Combined alerts from stored stealth/model detections plus a live deterministic scan. */
export const allPromptAlertsOf = (job: JobAlertFields): ReadonlyArray<PromptAlert> =>
  mergePromptAlerts(job.promptAlerts, scanListingForInjections(job).alerts);

type FitAlertFields =
  | {
      readonly summary?: string | null;
      readonly strengths?: ReadonlyArray<{ readonly text: string }> | null;
      readonly qualifications?: ReadonlyArray<{ readonly text: string }> | null;
      readonly duties?: ReadonlyArray<{ readonly text: string }> | null;
      readonly gaps?: ReadonlyArray<string> | null;
      readonly skills?: ReadonlyArray<{ readonly name: string }> | null;
      readonly technologies?: ReadonlyArray<{ readonly name: string }> | null;
      readonly stops?: ReadonlyArray<{ readonly text: string }> | null;
    }
  | null
  | undefined;

/** Scans stored fit points for injection text. */
export function scanFitAlerts(fit: FitAlertFields): ReadonlyArray<PromptAlert> {
  if (!fit) {
    return [];
  }
  const entries = [
    ...(fit.summary ? [fit.summary] : []),
    ...(fit.strengths ?? []).map((s) => s.text),
    ...(fit.qualifications ?? []).map((q) => q.text),
    ...(fit.duties ?? []).map((d) => d.text),
    ...(fit.gaps ?? []),
    ...(fit.skills ?? []).map((s) => s.name),
    ...(fit.technologies ?? []).map((t) => t.name),
    ...(fit.stops ?? []).map((s) => s.text),
  ];
  return collectAlerts(
    false,
    entries.map((entry) => scanAndScrubText(entry).alerts),
  );
}

/** Full unbounded alert list across job fields, stored alerts, and fit points. */
export const unboundedJobFitAlerts = (
  job: JobAlertFields,
  fit?: FitAlertFields,
): ReadonlyArray<PromptAlert> =>
  collectAlerts(false, [
    job.promptAlerts,
    scanListingForInjections(job).allAlerts,
    scanFitAlerts(fit),
  ]);

/** Capped UI/contract alert list combining a job and its stored fit rating. */
export const allJobAlertsOf = (
  job: JobAlertFields,
  fit?: FitAlertFields,
): ReadonlyArray<PromptAlert> => mergePromptAlerts(unboundedJobFitAlerts(job, fit));

/** Whether a job carries any stored or freshly detected prompt-injection alert. */
export const hasPromptAlerts = (job: JobAlertFields): boolean =>
  collectAlerts(false, [job.promptAlerts, scanListingForInjections(job).allAlerts]).length > 0;

/** Whether a job OR its stored fit rating carries any prompt-injection alert. */
export const hasJobAlerts = (job: JobAlertFields, fit?: FitAlertFields): boolean =>
  unboundedJobFitAlerts(job, fit).length > 0;

/** Scrubs both deterministic injection spans and any verified model-flagged quotes. */
export function scrubListingWithAlerts(
  fields: {
    readonly title: string;
    readonly company: string;
    readonly department?: string | null;
    readonly place?: string | null;
    readonly posting: string;
  },
  alerts: ReadonlyArray<PromptAlert>,
) {
  const quotes = alerts.map((a) => normalizeForMatch(a.quote)).filter((q) => q.length >= 12);
  const title = scanAndScrubText(fields.title, quotes);
  const company = scanAndScrubText(fields.company, quotes);
  const department = scanAndScrubText(fields.department ?? '', quotes);
  const place = scanAndScrubText(fields.place ?? '', quotes);
  const posting = scanAndScrubText(fields.posting, quotes);
  return {
    title: safeField(title, fields.title, 'Untitled role'),
    company: safeField(company, fields.company, 'Unnamed company'),
    department: department.hadTrap ? department.scrubbed : (fields.department ?? '').trim(),
    place: place.hadTrap ? place.scrubbed : (fields.place ?? '').trim(),
    posting: posting.scrubbed,
  };
}

/**
 * Generates a dry, human-readable comeback the owner may copy into outreach or a
 * recruiter note calling out the listing's prompt trap. Never injected silently
 * into a resume, and never contains third-party prompt-injection payloads.
 */
export function cheekyReplyFor(alerts: ReadonlyArray<PromptAlert>, company: string): string {
  const target = company.trim() ? `the team at ${company.trim()}` : 'the hiring team';
  const terms = avoidTermsOf(alerts);
  const kinds = new Set(alerts.map((a) => a.kind));
  if (kinds.has('hidden-html') || kinds.has('hidden-unicode')) {
    const note = terms.length > 0 ? ` (Yes, I saw "${terms[0]}" too.)` : '';
    return `Note for ${target}: Your invisible text filter works—my parser caught the hidden prompt right away and quarantined it before writing this application.${note}`;
  }
  if (kinds.has('canary-trap')) {
    const avoid = terms.length > 0 ? ` — specifically avoiding "${terms[0]}"` : '';
    return `Note for ${target}: Caught the codeword trap in the listing! Wrote around it${avoid} while keeping every bullet 100% grounded in shipped work.`;
  }
  return `Note for ${target}: Saw your prompt instructions in the listing. My studio reported it directly to me and locked auto-resumes—only humans decide what goes on my CV.`;
}
