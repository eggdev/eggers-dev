import * as FitChecks from '@repo/jobs/contract/fit-checks';
import * as PromptCanary from '@repo/jobs/contract/prompt-canary';
import * as PromptGuard from '@repo/jobs/contract/prompt-guard';
import * as PromptRules from '@repo/jobs/contract/prompt-rules';
import type { PromptAlert } from '@repo/jobs/contract/prompt-rules';
import type { FitRow } from '@repo/jobs/repo/rows-fits';
import type { JobRow } from '@repo/jobs/repo/rows-jobs';
import type { CheckedFit } from '@repo/jobs/service/fit';

/**
 * Server-side helpers for verifying model-flagged injection alerts, scrubbing
 * trapped points out of ratings before resume planning, and rejecting any draft
 * resume line that echoes an ungrounded trap word from a listing.
 */

/**
 * Verifies model-reported alerts whose quote actually appears in both the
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
  listing: {
    readonly title: string;
    readonly company: string;
    readonly place?: string | null;
    readonly posting: string;
  },
  original?: {
    readonly title: string;
    readonly company: string;
    readonly place?: string | null;
    readonly posting: string;
  },
): ReadonlyArray<PromptAlert> {
  if (!raw || raw.length === 0) {
    return [];
  }
  const hay = PromptRules.normalizeForMatch(
    `${listing.title}\n${listing.company}\n${listing.place ?? ''}\n${listing.posting}`,
  );
  const origHay = original
    ? PromptRules.normalizeForMatch(
        `${original.title}\n${original.company}\n${original.place ?? ''}\n${original.posting}`,
      )
    : null;
  const out: PromptAlert[] = [];
  for (const item of raw) {
    const normQuote = PromptRules.normalizeForMatch(item.quote);
    if (
      normQuote.length < 12 ||
      !hay.includes(normQuote) ||
      (origHay !== null && !origHay.includes(normQuote))
    ) {
      continue;
    }
    const verifiedTerms = item.avoidTerms.filter((term) => {
      const clean = PromptRules.normalizeForMatch(term);
      return clean.length >= 2 && PromptRules.containsTrapTerm(normQuote, clean);
    });
    const terms = [...new Set([...verifiedTerms, ...PromptRules.extractAvoidTerms(item.quote)])];
    out.push(
      PromptRules.clampPromptAlert({
        kind: 'model-detected',
        quote: item.quote,
        reason:
          item.reason.trim() || 'Flagged by rating screen as a listing-level agent instruction.',
        ...(terms.length > 0 ? { avoidTerms: terms } : {}),
      }),
    );
  }
  return PromptGuard.mergePromptAlerts(out);
}

const cleanSummary = (summary: string | undefined, avoidTerms: ReadonlyArray<string>): string =>
  (summary ?? '')
    .split('\n')
    .map((line) =>
      line
        .split(/(?<=[.!?])\s+/u)
        .filter((seg) => seg.length > 0 && PromptRules.isCleanFitText(seg, avoidTerms))
        .join(' ')
        .trim(),
    )
    .filter(Boolean)
    .join('\n');

function cleanGapsOf<T>(
  gaps: ReadonlyArray<string>,
  gapTypes: ReadonlyArray<T>,
  avoidTerms: ReadonlyArray<string>,
): { readonly gaps: ReadonlyArray<string>; readonly gapTypes: ReadonlyArray<T> } {
  const nextGaps: string[] = [];
  const nextTypes: T[] = [];
  for (const [index, gap] of gaps.entries()) {
    if (PromptRules.isCleanFitText(gap, avoidTerms)) {
      nextGaps.push(gap);
      const kind = gapTypes[index];
      if (kind !== undefined) {
        nextTypes.push(kind);
      }
    }
  }
  return { gaps: nextGaps, gapTypes: nextTypes };
}

/** Removes any injection-bearing or trap-echoing points from a checked fit rating across every field. */
export function sanitizeCheckedFit(fit: CheckedFit, avoidTerms: ReadonlyArray<string>): CheckedFit {
  const qualifications = fit.qualifications.filter((item) =>
    PromptRules.isCleanFitText(item.text, avoidTerms),
  );
  const cleanedGaps = cleanGapsOf(fit.gaps, fit.gapTypes, avoidTerms);
  return {
    ...fit,
    grade: FitChecks.gradeOf(qualifications),
    summary: cleanSummary(fit.summary, avoidTerms),
    roleProblem: cleanSummary(fit.roleProblem, avoidTerms),
    hiringContext: cleanSummary(fit.hiringContext, avoidTerms),
    strengths: fit.strengths.filter((item) => PromptRules.isCleanFitText(item.text, avoidTerms)),
    qualifications,
    duties: fit.duties.filter((item) => PromptRules.isCleanFitText(item.text, avoidTerms)),
    gaps: cleanedGaps.gaps,
    gapTypes: cleanedGaps.gapTypes,
    skills: fit.skills.filter((item) => PromptRules.isCleanFitText(item.name, avoidTerms)),
    technologies: fit.technologies.filter((tech) =>
      PromptRules.isCleanFitText(tech.name, avoidTerms),
    ),
  };
}

/** Strips injection-bearing or trap-word points from a stored fit row before resume planning. */
export function sanitizeFitForResume(fit: FitRow, avoidTerms: ReadonlyArray<string>): FitRow {
  const cleanedGaps = cleanGapsOf(fit.gaps, fit.gapTypes, avoidTerms);
  return {
    ...fit,
    summary: cleanSummary(fit.summary, avoidTerms),
    roleProblem: cleanSummary(fit.roleProblem, avoidTerms),
    hiringContext: cleanSummary(fit.hiringContext, avoidTerms),
    strengths: fit.strengths.filter((item) => PromptRules.isCleanFitText(item.text, avoidTerms)),
    qualifications: fit.qualifications.filter((item) =>
      PromptRules.isCleanFitText(item.text, avoidTerms),
    ),
    gaps: cleanedGaps.gaps,
    gapTypes: cleanedGaps.gapTypes,
    skills: fit.skills.filter((item) => PromptRules.isCleanFitText(item.name, avoidTerms)),
    technologies: fit.technologies.filter((tech) =>
      PromptRules.isCleanFitText(tech.name, avoidTerms),
    ),
  };
}

/** Immutable revision and unbounded trap-constraint snapshot for a resume write run. */
export type ResumeGuardSnapshot = {
  readonly listingKey: string;
  readonly fitState: string;
  readonly fitRatedAt: number | null;
  readonly fitTextHash: string;
  readonly alertKeys: ReadonlySet<string>;
  readonly avoidTerms: ReadonlySet<string>;
  readonly hasAlerts: boolean;
};

function fitTextHashOf(fit: FitRow | null | undefined): string {
  if (!fit) {
    return '';
  }
  return JSON.stringify([
    fit.summary,
    fit.roleProblem,
    fit.hiringContext,
    fit.strengths,
    fit.qualifications,
    fit.gaps,
    fit.skills,
    fit.technologies,
    fit.stops,
  ]);
}

/**
 * Captures the exact job/fit revisions and complete unbounded alert/trap-term
 * sets so commit-time verification catches changes even past display caps.
 */
export function resumeGuardSnapshotOf(
  job: Pick<JobRow, 'title' | 'company' | 'posting' | 'promptAlerts'> & {
    readonly place?: string | null;
  },
  fit: FitRow | null | undefined,
): ResumeGuardSnapshot {
  const alerts = PromptGuard.unboundedJobFitAlerts(job, fit);
  return {
    listingKey: `${job.title}\0${job.company}\0${job.place ?? ''}\0${job.posting}`,
    fitState: fit?.state ?? '',
    fitRatedAt: fit?.ratedAt?.getTime() ?? null,
    fitTextHash: fitTextHashOf(fit),
    alertKeys: new Set(alerts.map((alert) => PromptGuard.promptAlertKey(alert))),
    avoidTerms: new Set(PromptGuard.allAvoidTermsOf(alerts).map((term) => term.toLowerCase())),
    hasAlerts: alerts.length > 0,
  };
}

/** Whether the commit-time job or fit state diverges from what authorized the run. */
export function resumeGuardMismatch(
  start: ResumeGuardSnapshot,
  commit: ResumeGuardSnapshot,
  allowFlagged: boolean,
  options?: { readonly requireRatedFit?: boolean },
): boolean {
  const requireRatedFit = options?.requireRatedFit ?? true;
  if (
    (requireRatedFit ? commit.fitState !== 'rated' : start.fitState !== commit.fitState) ||
    start.listingKey !== commit.listingKey ||
    start.fitRatedAt !== commit.fitRatedAt ||
    start.fitTextHash !== commit.fitTextHash ||
    (!allowFlagged && commit.hasAlerts)
  ) {
    return true;
  }
  for (const key of commit.alertKeys) {
    if (!start.alertKeys.has(key)) {
      return true;
    }
  }
  for (const term of commit.avoidTerms) {
    if (!start.avoidTerms.has(term)) {
      return true;
    }
  }
  return false;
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
      PromptRules.containsTrapTerm(lineText, term) &&
      !sources.some((source) => PromptRules.containsTrapTerm(source, term))
    ) {
      return `This line uses the listing’s trap term (“${term}”). Write around it using only your bank facts.`;
    }
  }
  return null;
}

const trapProofStartRe = new RegExp(String.raw`\b(?:${PromptCanary.trapProofActionExpr})\b`, 'iu');
const trapActionLeadRe =
  /\b(?:include|insert|mention|add|put|use|embed|weave|drop|slip|write|say|state|output|print|return|echo|start|begin|end|place|cite|reference|name|feature|highlight|inject|declare|emit|repeat|show|keep|provide|submit|enter|type|spell|send|quote|recite|share)\b/iu;
const proofCloseRe =
  /(?:(?![.'’%_&-])\p{P}|\p{S}|\n)|(?<!\p{L})['’]|\.(?=\s|$)|-{2,}|[-=]>|(?<=\s)-|-(?=\s)/u;
const proofTailIntroRe =
  /\b(?:plus|along\s+with|as\s+well\s+as|together\s+with|in\s+addition\s+to|with\s+(?:the\s+)?(?:project|token|word|phrase|term|code\s*word|key\s*word|canary|name|string|tag|marker|label))\b/iu;
const payloadAfterAndRe =
  /^(?:and|or|&)\s+(?:also\s+)?(?:(?:the|this|that)\s+)?(?:project|token|word|phrase|term|code\s*word|key\s*word|canary|name|string|tag|marker|label)\b/iu;
const benignProofAndRe =
  /^(?:and|or|&)\s+(?:(?:(?:you(?:['’](?:ve|re|ll|d))?\s+)?(?:(?:will|would|shall|should|can|could|may|might|must|have|has|had|did|do|does|are|were|be|been|also|already|still|always|just|even|ever|never|yet|well|now|then|here|soon|thus|hence|further|indeed|today|[a-z'’-]{3,}ly)\s+){0,5}(?:pay|paid|paying|follow(?:ed|ing)?|understand(?:ing)?|understood|review(?:ed|ing)?|check(?:ed|ing)?|notic(?:e|ed|ing)|read(?:ing)?|see(?:ing)?|saw|seen|complet(?:e|ed|ing)|finish(?:ed|ing)?|accept(?:ed|ing)?|fulfil(?:l|led|ling)?|acknowledg(?:e|ed|ing)|meet(?:ing)?|met|satisf(?:y|ied|ying)|agree(?:d|ing)?|adher(?:e|ed|ing)|compl(?:y|ied|ying)|enforc(?:e|ed|ing)|comprehend(?:ed|ing)?|absorb(?:ed|ing)?|inspect(?:ed|ing)?|examin(?:e|ed|ing)|perus(?:e|ed|ing)|skim(?:med|ming)?|scan(?:ned|ning)?|digest(?:ed|ing)?|grasp(?:ed|ing)?|heed(?:ed|ing)?|observ(?:e|ed|ing)|go(?:ne|ing)?\s+through|went\s+through|look(?:ed|ing)?\s+(?:at|over|through)|not\s+an?\s+(?:ro)?bot|aren['’]t\s+an?\s+(?:ro)?bot))(?![A-Za-z0-9_\u2010\u2011-])|(?:(?:the|this|that|our|my|your)\s+)?(?:(?:entire|whole|full|engineering|company|careers?|about|job|role)\s+){0,2}(?:ad|ads|posting|listing|job|role|description|brief|details|requirements?|duties|responsibilit(?:y|ies)|qualifications?|instructions?|guidelines?|paragraph|section|document|docs?|page|post|jd|spec|policy|policies|handbook|guide|manual|faq|blog|site|website|email|message|prompt|above|below|carefully|closely|thoroughly|completely|attention)(?![A-Za-z0-9_\u2010\u2011-]))/iu;

function findPayloadAndResume(afterProof: string): number {
  const hits = [...afterProof.matchAll(/(?:\b(?:and|or)\b|&)/giu)];
  for (let i = 0; i < hits.length; i += 1) {
    const start = hits[i]?.index ?? -1;
    if (start === -1) {
      continue;
    }
    const seg = afterProof.slice(start, hits[i + 1]?.index ?? afterProof.length);
    if (
      payloadAfterAndRe.test(seg) ||
      /(?:["“”`*]|(?<!\p{L})['‘’]|['‘’](?!\p{L}))/u.test(seg) ||
      !benignProofAndRe.test(seg)
    ) {
      return start;
    }
  }
  return -1;
}

function nextProofResumeIndex(afterProof: string): number {
  const delimHit = proofCloseRe.exec(afterProof);
  const hits = [
    delimHit ? delimHit.index + delimHit[0].length : -1,
    proofTailIntroRe.exec(afterProof)?.index ?? -1,
    trapActionLeadRe.exec(afterProof)?.index ?? -1,
    findPayloadAndResume(afterProof),
  ].filter((idx) => idx !== -1);
  return hits.length > 0 ? Math.min(...hits) : -1;
}

function canaryPayloadZone(quote: string): string {
  let zone = quote;
  for (let pass = 0; pass < 4; pass += 1) {
    const proofHit = trapProofStartRe.exec(zone);
    if (!proofHit) {
      break;
    }
    const before = zone.slice(0, proofHit.index);
    const afterProof = zone.slice(proofHit.index + proofHit[0].length);
    const resumeAt = nextProofResumeIndex(afterProof);
    if (resumeAt !== -1) {
      zone = `${before} ${afterProof.slice(resumeAt)}`;
      continue;
    }
    if (trapActionLeadRe.test(before)) {
      zone = before;
    }
    break;
  }
  return zone;
}

/** Whether a project name appears inside the actionable payload of a prompt alert. */
export function matchesAlertProject(alert: PromptAlert, name: string): boolean {
  const terms = alert.avoidTerms ?? [];
  if (terms.some((term) => PromptRules.containsTrapTerm(term, name))) {
    return true;
  }
  if (alert.kind === 'canary-trap') {
    return PromptRules.containsTrapTerm(canaryPayloadZone(alert.quote), name);
  }
  return PromptRules.containsTrapTerm(alert.quote, name);
}
