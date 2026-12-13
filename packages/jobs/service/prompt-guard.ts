import { gradeOf } from '@repo/jobs/contract/fit-checks';
import { avoidTermsOf, hasPromptAlerts, mergePromptAlerts } from '@repo/jobs/contract/prompt-guard';
import {
  clampPromptAlert,
  extractAvoidTerms,
  matchPromptRule,
  normalizeForMatch,
} from '@repo/jobs/contract/prompt-rules';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import type { FitRow } from '@repo/jobs/repo/schema';
import type { CheckedFit } from '@repo/jobs/service/fit';

/**
 * Server-side helpers for verifying model-flagged injection alerts, scrubbing
 * trapped points out of ratings before resume planning, and rejecting any draft
 * resume line that echoes an ungrounded trap word from a listing.
 */

const isWordChar = (ch: string | undefined) => ch !== undefined && /[\p{L}\p{N}]/u.test(ch);

/**
 * Checks whether `haystack` contains `term`, respecting word boundaries when
 * `term` starts or ends with a word character so short trap words never match
 * unrelated words like `"cat"` inside `"application"`.
 */
function containsTrapTerm(haystack: string, term: string): boolean {
  const needle = normalizeForMatch(term);
  const cleanHay = normalizeForMatch(haystack);
  if (needle.length < 2 || !cleanHay) {
    return false;
  }
  const boundStart = isWordChar(needle[0]);
  const boundEnd = isWordChar(needle.at(-1));
  let from = 0;
  while (from <= cleanHay.length - needle.length) {
    const at = cleanHay.indexOf(needle, from);
    if (at === -1) {
      return false;
    }
    const leftOk = !boundStart || !isWordChar(cleanHay[at - 1]);
    const rightOk = !boundEnd || !isWordChar(cleanHay[at + needle.length]);
    if (leftOk && rightOk) {
      return true;
    }
    from = at + 1;
  }
  return false;
}

/**
 * Keeps only model-reported alerts whose quote actually appears in both the
 * scrubbed listing passed to the model and the original listing (so quotes cannot
 * span scrubbed gaps or cite synthetic fallback labels), and whose `avoidTerms`
 * stand inside that verified quote.
 */
export function verifiedModelAlerts(
  raw:
    | ReadonlyArray<{
        readonly quote: string;
        readonly reason: string;
        readonly avoidTerms: ReadonlyArray<string>;
      }>
    | undefined,
  listing: { readonly title: string; readonly company: string; readonly posting: string },
  original?: { readonly title: string; readonly company: string; readonly posting: string },
): ReadonlyArray<PromptAlert> {
  if (!raw || raw.length === 0) {
    return [];
  }
  const hay = normalizeForMatch(`${listing.title}\n${listing.company}\n${listing.posting}`);
  const origHay = original
    ? normalizeForMatch(`${original.title}\n${original.company}\n${original.posting}`)
    : null;
  const out: Array<PromptAlert> = [];
  for (const item of raw) {
    const normQuote = normalizeForMatch(item.quote);
    if (
      normQuote.length < 12 ||
      !hay.includes(normQuote) ||
      (origHay !== null && !origHay.includes(normQuote))
    ) {
      continue;
    }
    const verifiedTerms = item.avoidTerms.filter((term) => {
      const clean = normalizeForMatch(term);
      return clean.length >= 2 && containsTrapTerm(normQuote, clean);
    });
    const terms = [...new Set([...verifiedTerms, ...extractAvoidTerms(item.quote)])];
    out.push(
      clampPromptAlert({
        kind: 'model-detected',
        quote: item.quote,
        reason:
          item.reason.trim() || 'Flagged by rating screen as a listing-level agent instruction.',
        ...(terms.length > 0 ? { avoidTerms: terms } : {}),
      }),
    );
  }
  return mergePromptAlerts(out);
}

const cleanPoint = (line: string, avoidTerms: ReadonlyArray<string>) =>
  matchPromptRule(line) === null && !avoidTerms.some((term) => containsTrapTerm(line, term));

/** Removes any injection-bearing or trap-echoing points from a checked fit rating. */
export function sanitizeCheckedFit(fit: CheckedFit, avoidTerms: ReadonlyArray<string>): CheckedFit {
  const qualifications = fit.qualifications.filter((item) => cleanPoint(item.text, avoidTerms));
  return {
    ...fit,
    grade: gradeOf(qualifications),
    strengths: fit.strengths.filter((item) => cleanPoint(item.text, avoidTerms)),
    qualifications,
    duties: fit.duties.filter((item) => cleanPoint(item.text, avoidTerms)),
    skills: fit.skills.filter((item) => cleanPoint(item.name, avoidTerms)),
  };
}

/** Strips injection-bearing or trap-word points from a stored fit row before resume planning. */
export function sanitizeFitForResume(fit: FitRow, avoidTerms: ReadonlyArray<string>): FitRow {
  return {
    ...fit,
    strengths: fit.strengths.filter((item) => cleanPoint(item.text, avoidTerms)),
    qualifications: fit.qualifications.filter((item) => cleanPoint(item.text, avoidTerms)),
  };
}

/** Collects alerts if any stored fit points still carry deterministic injection phrasing. */
export function scanFitTexts(fit: {
  readonly strengths: ReadonlyArray<{ readonly text: string }>;
  readonly qualifications: ReadonlyArray<{ readonly text: string }>;
}): ReadonlyArray<PromptAlert> {
  const texts = [...fit.strengths.map((s) => s.text), ...fit.qualifications.map((q) => q.text)];
  const found: Array<PromptAlert> = [];
  for (const text of texts) {
    const hit = matchPromptRule(text);
    if (hit) {
      const terms = extractAvoidTerms(text);
      found.push(
        clampPromptAlert({
          kind: hit.kind,
          quote: text,
          reason: hit.reason,
          ...(terms.length > 0 ? { avoidTerms: terms } : {}),
        }),
      );
    }
  }
  return mergePromptAlerts(found);
}

/** Whether either the job itself or its stored fit points carry a prompt-injection signal. */
export function hasJobOrFitAlerts(
  job: Parameters<typeof hasPromptAlerts>[0],
  fit:
    | {
        readonly strengths: ReadonlyArray<{ readonly text: string }>;
        readonly qualifications: ReadonlyArray<{ readonly text: string }>;
      }
    | null
    | undefined,
): boolean {
  return hasPromptAlerts(job) || (fit ? scanFitTexts(fit).length > 0 : false);
}

/** Whether `after` introduces a trap term that was not already checked against `before`. */
export function hasNewTrapTerms(
  before: ReadonlyArray<PromptAlert>,
  after: ReadonlyArray<PromptAlert>,
): boolean {
  const known = new Set(avoidTermsOf(before).map((term) => term.toLowerCase()));
  return avoidTermsOf(after).some((term) => !known.has(term.toLowerCase()));
}

/**
 * Deterministic gate run on every candidate resume line: rejects any trap word
 * from the listing unless the cited bank sources already state it verbatim.
 */
export function avoidTermProblem(
  lineText: string,
  sources: ReadonlyArray<string>,
  avoidTerms: ReadonlyArray<string>,
): string | null {
  for (const term of avoidTerms) {
    if (
      containsTrapTerm(lineText, term) &&
      !sources.some((source) => containsTrapTerm(source, term))
    ) {
      return `This line uses the listing’s trap term (“${term}”). Write around it using only your bank facts.`;
    }
  }
  return null;
}
