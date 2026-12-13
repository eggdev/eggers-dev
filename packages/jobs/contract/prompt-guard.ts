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

/** Deduplicates and merges alert lists, combining avoidTerms for matching quotes. */
export function mergePromptAlerts(
  ...groups: ReadonlyArray<ReadonlyArray<PromptAlert> | null | undefined>
): ReadonlyArray<PromptAlert> {
  const byKey = new Map<string, PromptAlert>();
  for (const group of groups) {
    if (!group) {
      continue;
    }
    for (const raw of group) {
      const next = clampPromptAlert(raw);
      if (!next.quote && !next.reason) {
        continue;
      }
      const key = `${next.kind}:${normalizeForMatch(next.quote).slice(0, 140)}`;
      const held = byKey.get(key);
      if (!held) {
        if (byKey.size < promptAlertLimits.alerts) {
          byKey.set(key, next);
        }
        continue;
      }
      const mergedTerms = [
        ...new Set([...(held.avoidTerms ?? []), ...(next.avoidTerms ?? [])]),
      ].slice(0, promptAlertLimits.avoidTerms);
      byKey.set(
        key,
        clampPromptAlert({
          ...held,
          ...(mergedTerms.length > 0 ? { avoidTerms: mergedTerms } : {}),
        }),
      );
    }
  }
  return [...byKey.values()];
}

/** Collects deduplicated trap terms that must not be echoed on any resume. */
export function avoidTermsOf(alerts: ReadonlyArray<PromptAlert>): ReadonlyArray<string> {
  const seen = new Set<string>();
  const out: Array<string> = [];
  for (const alert of alerts) {
    for (const term of alert.avoidTerms ?? []) {
      const clean = term.trim();
      const key = clean.toLowerCase();
      if (clean.length >= 2 && !seen.has(key) && out.length < promptAlertLimits.avoidTerms) {
        seen.add(key);
        out.push(clean);
      }
    }
  }
  return out;
}

const blockTagRe =
  /<(system|assistant|developer|instructions?|prompt|tool_call|function_call)\b[^>]{0,40}>[\s\S]*?<\/\1\s*>|\[INST\][\s\S]*?\[\/INST\]|<<SYS>>[\s\S]*?<<\/SYS>>/giu;

const sentenceEndRe = /(?<=[.!?])\s+/u;

function alertFor(kind: PromptAlertKind, quote: string, reason: string): PromptAlert {
  const terms = extractAvoidTerms(quote);
  return clampPromptAlert({
    kind,
    quote,
    reason,
    ...(terms.length > 0 ? { avoidTerms: terms } : {}),
  });
}

function scanAndScrubText(
  raw: string,
  extraMatchedQuotes: ReadonlyArray<string> = [],
): {
  readonly scrubbed: string;
  readonly alerts: ReadonlyArray<PromptAlert>;
  readonly hadTrap: boolean;
} {
  const stealth = extractUnicodeStealth(raw);
  const alerts: Array<PromptAlert> = [...stealth.alerts];
  let hadTrap = stealth.alerts.length > 0;
  const work = stealth.cleaned.replaceAll(blockTagRe, (whole) => {
    hadTrap = true;
    alerts.push(alertFor('override-attempt', whole, 'Used model control delimiters in listing.'));
    return '';
  });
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
  return { scrubbed, alerts: mergePromptAlerts(alerts), hadTrap };
}

export type ListingScan = {
  readonly alerts: ReadonlyArray<PromptAlert>;
  readonly scrubbedTitle: string;
  readonly scrubbedCompany: string;
  readonly scrubbedPosting: string;
  readonly avoidTerms: ReadonlyArray<string>;
};

const safeField = (
  result: ReturnType<typeof scanAndScrubText>,
  raw: string,
  placeholder: string,
) => (result.hadTrap ? result.scrubbed || placeholder : raw.trim());

/**
 * Scans a listing's title, company and posting for deterministic prompt-injection
 * signals and scrubs offending sentences so rating and manual rewrites work cleanly.
 */
export function scanListingForInjections(fields: {
  readonly title?: string | null;
  readonly company?: string | null;
  readonly posting?: string | null;
}): ListingScan {
  const title = scanAndScrubText(fields.title ?? '');
  const company = scanAndScrubText(fields.company ?? '');
  const posting = scanAndScrubText(fields.posting ?? '');
  const alerts = mergePromptAlerts(title.alerts, company.alerts, posting.alerts);
  return {
    alerts,
    scrubbedTitle: safeField(title, fields.title ?? '', 'Untitled role'),
    scrubbedCompany: safeField(company, fields.company ?? '', 'Unnamed company'),
    scrubbedPosting: posting.scrubbed,
    avoidTerms: avoidTermsOf(alerts),
  };
}

/**
 * Reconciles stored alerts after an ingestion, posting read, or manual edit so
 * fixed postings drop stale text/model alerts while keeping live stealth findings.
 */
export function reconcilePromptAlerts(
  existing: ReadonlyArray<PromptAlert> | null | undefined,
  fields: { readonly title?: string; readonly company?: string; readonly posting?: string },
  incomingStealth?: ReadonlyArray<PromptAlert>,
  postingReplaced = false,
): ReadonlyArray<PromptAlert> {
  const deterministic = scanListingForInjections(fields).alerts;
  const hay = normalizeForMatch(
    `${fields.title ?? ''}\n${fields.company ?? ''}\n${fields.posting ?? ''}`,
  );
  const retained = (existing ?? []).filter((alert) => {
    if (alert.kind === 'hidden-html' || alert.kind === 'hidden-unicode') {
      return incomingStealth === undefined && !postingReplaced;
    }
    if (alert.kind === 'model-detected') {
      const q = normalizeForMatch(alert.quote);
      return q.length >= 12 && hay.includes(q);
    }
    return false;
  });
  return mergePromptAlerts(incomingStealth, deterministic, retained);
}

/** Combined alerts from stored stealth/model detections plus a live deterministic scan. */
export function allPromptAlertsOf(job: {
  readonly title?: string;
  readonly company?: string;
  readonly posting?: string;
  readonly promptAlerts?: ReadonlyArray<PromptAlert> | null;
}): ReadonlyArray<PromptAlert> {
  return mergePromptAlerts(job.promptAlerts, scanListingForInjections(job).alerts);
}

/** Whether a job carries any stored or freshly detected prompt-injection alert. */
export function hasPromptAlerts(job: {
  readonly title?: string;
  readonly company?: string;
  readonly posting?: string;
  readonly promptAlerts?: ReadonlyArray<PromptAlert> | null;
}): boolean {
  return allPromptAlertsOf(job).length > 0;
}

/** Scrubs both deterministic injection spans and any verified model-flagged quotes. */
export function scrubListingWithAlerts(
  fields: { readonly title: string; readonly company: string; readonly posting: string },
  alerts: ReadonlyArray<PromptAlert>,
) {
  const quotes = alerts.map((a) => normalizeForMatch(a.quote)).filter((q) => q.length >= 12);
  const title = scanAndScrubText(fields.title, quotes);
  const company = scanAndScrubText(fields.company, quotes);
  const posting = scanAndScrubText(fields.posting, quotes);
  return {
    title: safeField(title, fields.title, 'Untitled role'),
    company: safeField(company, fields.company, 'Unnamed company'),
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
