import * as Technologies from '@repo/bank/contract/technologies';
import type { CompanyStage } from '@repo/jobs/contract/career-direction';
import type { FitQualification, GapType, LevelVerdict } from '@repo/jobs/contract/fit-checks';
import * as Jobs from '@repo/jobs/contract/jobs';
import type { Recommendation } from '@repo/jobs/contract/jobs';
import type { PreferenceLists } from '@repo/jobs/contract/preferences';
import * as PrepGroundingParen from '@repo/jobs/contract/prep-grounding-paren';
import * as PrepGroundingPolarity from '@repo/jobs/contract/prep-grounding-polarity';
import type { NegMatcherSpec } from '@repo/jobs/contract/prep-grounding-polarity';
import type { TechnologyEvidence } from '@repo/jobs/service/fit-technologies';
import * as Qualifications from '@repo/jobs/service/qualifications';

const strongAlignmentThreshold = 0.65;

const encoder = new TextEncoder();

export function fnv1aHex(input: string, seed = 14_695_981_039_346_656_037n): string {
  let hash = seed;
  const prime = 1_099_511_628_211n;
  const mask = (1n << 64n) - 1n;
  for (const byte of encoder.encode(input)) {
    hash ^= BigInt(byte);
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, '0');
}

export const clipText = (text: string, max: number): string => {
  const normalized = text.replaceAll(/\s+/gu, ' ').trim();
  return normalized.length <= max ? normalized : normalized.slice(0, max).trimEnd();
};

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const clampInt = (value: number, min: number, max: number): number =>
  Math.round(clamp(value, min, max));

export type TriagePreferences = Pick<PreferenceLists, 'targetStages' | 'workPace'>;

const stageSignals: ReadonlyArray<{ readonly stage: CompanyStage; readonly re: RegExp }> = [
  {
    stage: 'seed',
    re: /\b(?:pre[-\s]?seed|seed[-\s]+stage|seed[-\s]+funded|seed[-\s]+round|seed\s+startup|founding\s+engineer)\b/iu,
  },
  {
    stage: 'early',
    re: /\b(?:early[-\s]+stage|series\s+[ab](?:\s+startup|\s+company|\b))\b/iu,
  },
  {
    stage: 'growth',
    re: /\b(?:growth[-\s]+stage|late[-\s]+stage|series\s+[c-f](?:\s+startup|\s+company|\b)|scale[-\s]?up)\b/iu,
  },
  {
    stage: 'public',
    re: /\b(?:publicly[-\s]+traded|public\s+company|nyse\b|nasdaq\b|fortune\s+(?:100|500)\b|post[-\s]+ipo)\b/iu,
  },
];

const ownerSustainablePaceRe =
  /\b(?:sustainable|balanced?|work[-\s]?life|wlb|40[-\s]?(?:h|hr|hrs|hours?)|45[-\s]?(?:h|hr|hrs|hours?)|low\s+pressure|calm|async|flexible|steady|healthy)\b/iu;
const ownerIntensePaceRe =
  /\b(?:intense|high[-\s]?intensity|crunch|hardcore|996|(?:5[5-9]|[6-9]\d|1\d\d)\+?[-\s]?(?:h|hr|hrs|hours?)|high\s+urgency|move\s+fast|all[-\s]?in)\b/iu;
const postingIntensePaceRe =
  /\b(?:996|(?:5[5-9]|[6-9]\d|1\d\d)\+?(?:\s*[-–]\s*\d+)?[-\s]?(?:h|hr|hrs|hour|hours)\b(?:\s*(?:(?:\/|per|a)\s*)?(?:work[-\s]?)?(?:week|wk)s?)?|six\s+days\s+a\s+week|6\s+days\s+a\s+week|weekends?\s+(?:expected|required)|relentless\s+(?:pace|crunch)|always[-\s]?on|extreme\s+urgency|high[-\s]?intensity|hustle\s+culture|long\s+hours\s+(?:expected|required))\b/iu;
const postingCalmPaceRe =
  /\b(?:40[-\s]?(?:hour|hr|hrs|h)\s*(?:(?:\/|per|a)\s*(?:work[-\s]?)?(?:week|wk)s?|(?:work[-\s]?)?weeks?)|4[-\s]?day\s+work[-\s]?weeks?|sustainable\s+(?:\w+\s+)?(?:pace|hours|(?:work[-\s]?)?weeks?)|work[-\s]?life\s+balance|calm\s+company|balanced\s+(?:pace|hours|(?:work[-\s]?)?weeks?))\b/iu;
const negatedIntenseOnlyRe = /\b(?:crunch|weekends?(?:\s+(?:expected|required))?)\b/iu;
const postNegatedWeekendRe =
  /\b(?:weekends?|crunch|long\s+hours)\s+(?:are|is)\s+(?:not|never)\s+(?:expected|required)|\b(?:weekends?|crunch|long\s+hours)\s+(?:aren['’]t|isn['’]t)\s+(?:expected|required)\b/iu;
const paceHardSplitRe =
  /[.!?;–—\n]+|\b(?:but|however|though|although|while|whereas|yet|because|since|unless|whenever)\b|\b(?:as\s+(?:we|they|it|some|most|many|people|others|you|i|reported|noted|stated|mentioned|described|seen|known|shown|previously|often|sometimes)|so\s+(?:we|they|that))\b|\band\s+(?=(?:we|our|they|the|you|i|a|no|never|not)\b|(?:offer|expect|require|provide|guarantee|support|work|have)\b)/giu;
const paceListTailBreakRe =
  /[([]|\b(?:that|which|whichever|who|whoever|whom|whomever|whose|where|wherever|wherein|whereby|when|whenever|while|whilst|because|since|as|if|unless|although|though|despite|so|until|before|after|even\s+(?:if|though|when))\b(?!-)/iu;
const paceBreakStartRe =
  /^(?:no|not|never|neither|nor|without|except|we|our|they|the|you|i|actually|instead|however|but|offer|expect|require|provide|guarantee|support|work|have|avoid|skip|don['’]t|doesn['’]t|do\s+not|aren['’]t|isn['’]t|are\s+not|is\s+not)\b/iu;
const paceCoordConjRe = /^(?:and|or|nor)\b/iu;
const paceNegationRe =
  /\b(?:no|not|never|neither|nor|without|zero|yet\s+to|avoid(?:s|ed|ing)?|skip(?:s|ped)?|refuse(?:s|d)?|don['’]t|doesn['’]t|didn['’]t|won['’]t|wouldn['’]t|can['’]t|cannot|shouldn['’]t|couldn['’]t|mustn['’]t|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|haven['’]t|hasn['’]t|hadn['’]t)\b/iu;
const stickyImmediateNegRe =
  /\s*(?:not|never)\s+(?:offered|available|provided|supported|guaranteed|expected|required|possible|realistic|standard|typical|the\s+norm)\b/iuy;
const paceSubordinatorRe =
  /\b(?:that|which|who|whom|whose|where|when|because|since|so|if|unless|until|before|after)\b/iu;
const pacePositiveVerbGlobalRe =
  /\b(?:offer\w*|expect\w*|requir\w*|provid\w*|guarante\w*|support\w*|prefer\w*|want\w*|have|has|build\w*|run\w*|enjoy\w*|valu\w*)\b/giu;
const paceNegSpec: NegMatcherSpec = {
  negRe: paceNegationRe,
  trailRe: PrepGroundingPolarity.trailingCopulaNegRe,
  subordRe: paceSubordinatorRe,
  maxWords: 4,
  stickyImmediateRe: stickyImmediateNegRe,
  posVerbGlobalRe: pacePositiveVerbGlobalRe,
};

const paceInlineCoordRe = /(?<!\s)\s+(?:and|or|nor)\s+(\S[\s\S]*)$/iu;
const paceListNegRe =
  /^\s*(?:not|never|neither|no)\b|\byet\s+to\b|(?:not|never|neither)\s+(?:an?|the)\b|\b(?:is|are|was|were)\s+not\b|\b(?:isn['’]t|aren['’]t|wasn['’]t|weren['’]t|avoid\w*|skip\w*|refuse\w*)\b/iu;
const paceFiniteVerbRe =
  /\b(?:is|are|was|were|will|would|can|could|may|might|should|has|have|had|offer\w*|expect\w*|requir\w*|provid\w*|support\w*)\b/iu;
const paceContactRelRe =
  /(?<!\s)\s+(?:i|we|you|they|he|she|my|our|your|their|his|her|the|some|most|many|people|everyone|someone)\b/iu;
const paceListHeadNounRe =
  /\b(?:compan(?:y|ies)|startups?|firms?|orgs?|organizations?|enterprises?|employers?|businesses?|teams?|roles?|jobs?|positions?|workplaces?|cultures?|workweeks?|schedules?|environments?|shops?|places?|outfits?|groups?|brands?|vendors?|studios?|agencies?|labs?|ventures?|corporations?|gigs?)\b/giu;
const paceAdverbAfterNounRe =
  /^(?:often|always|usually|still|really|also|just|only|never|rarely|typically|generally|normally|commonly|frequently|mostly|largely|actually|certainly|definitely|truly|clearly|simply|merely|already|currently|recently|increasingly|traditionally|historically)$/iu;

const nextTwoPaceWordsRe = /\s*(\S+)(?:\s+(\S+))?/uy;

function stripPaceHeadNounRelativeTail(text: string): string {
  for (const nounHit of text.matchAll(paceListHeadNounRe)) {
    const end = nounHit.index + nounHit[0].length;
    nextTwoPaceWordsRe.lastIndex = end;
    const nextWords = nextTwoPaceWordsRe.exec(text);
    const firstAfter = nextWords?.[1] ?? '';
    if (firstAfter === '') {
      continue;
    }
    const secondAfter = nextWords?.[2] ?? '';
    if (
      /^(?:and|or|nor)$/iu.test(firstAfter) ||
      paceFiniteVerbRe.test(firstAfter) ||
      (paceAdverbAfterNounRe.test(firstAfter) && paceFiniteVerbRe.test(secondAfter))
    ) {
      continue;
    }
    return text.slice(0, end);
  }
  return text;
}

function commaPaceGroupEnd(
  parts: ReadonlyArray<string>,
  start: number,
): { readonly end: number; readonly scannedTo: number; readonly hasNeg: boolean } {
  const first = parts[start] ?? '';
  const hasNeg = paceListNegRe.test(first);
  let end = start;
  for (let j = start + 1; j < parts.length; j += 1) {
    const next = parts[j] ?? '';
    const headPart = next.split(paceListTailBreakRe, 1)[0]?.trim() ?? next;
    const cleanHead = stripPaceHeadNounRelativeTail(headPart);
    if (paceCoordConjRe.test(cleanHead)) {
      return {
        end: paceBreakStartRe.test(cleanHead.replace(paceCoordConjRe, '').trim()) ? end : j,
        scannedTo: j,
        hasNeg,
      };
    }
    if (paceBreakStartRe.test(cleanHead)) {
      return { end, scannedTo: j, hasNeg };
    }
    const inline = cleanHead.match(paceInlineCoordRe);
    if (inline) {
      const beforeConj = cleanHead.slice(0, inline.index ?? 0);
      const afterConj = (inline[1] ?? '').trim();
      if (!paceFiniteVerbRe.test(beforeConj)) {
        return {
          end: paceBreakStartRe.test(afterConj) ? end : j,
          scannedTo: j,
          hasNeg,
        };
      }
    }
    const bareHead = cleanHead.split(paceContactRelRe, 1)[0] ?? cleanHead;
    if (cleanHead === '' || paceFiniteVerbRe.test(bareHead)) {
      return { end, scannedTo: j, hasNeg };
    }
    if (hasNeg) {
      end = j;
    }
  }
  return { end, scannedTo: parts.length, hasNeg };
}

function splitCommaPace(hardSeg: string): ReadonlyArray<string> {
  const parts = hardSeg
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '');
  if (parts.length <= 1) {
    return parts;
  }
  const out: string[] = [];
  let i = 0;
  let deadEnd = -1;
  while (i < parts.length) {
    const cur = parts[i] ?? '';
    if (i < deadEnd && !paceListNegRe.test(cur)) {
      out.push(cur);
      i += 1;
      continue;
    }
    const { end, scannedTo, hasNeg } = commaPaceGroupEnd(parts, i);
    if (!hasNeg && end === i) {
      deadEnd = Math.max(deadEnd, scannedTo);
    }
    out.push(end > i ? parts.slice(i, end + 1).join(', ') : cur);
    i = end + 1;
  }
  return out;
}

const splitPaceClauses = (text: string): ReadonlyArray<string> =>
  PrepGroundingParen.splitKeepingAdverbialYet(text, paceHardSplitRe).flatMap((seg) =>
    splitCommaPace(seg),
  );

function classifyMatches(
  text: string,
  pattern: RegExp,
): { readonly positive: boolean; readonly negated: boolean } {
  let positive = false;
  let negated = false;
  for (const seg of splitPaceClauses(text)) {
    let isNeg: ((start: number, end: number) => boolean) | undefined;
    for (const match of seg.matchAll(new RegExp(pattern.source, 'giu'))) {
      isNeg ??= PrepGroundingPolarity.createClauseNegMatcher(seg, paceNegSpec);
      if (isNeg(match.index, match.index + match[0].length)) {
        negated = true;
      } else {
        positive = true;
      }
    }
  }
  return { positive, negated };
}

function ownerPacePreference(raw: string): 'sustainable' | 'intense' | '' {
  const calmMatches = classifyMatches(raw, ownerSustainablePaceRe);
  const intenseMatches = classifyMatches(raw, ownerIntensePaceRe);
  const extraIntenseNeg = classifyMatches(raw, negatedIntenseOnlyRe).negated;
  const sustainable = calmMatches.positive || intenseMatches.negated || extraIntenseNeg;
  const intense = intenseMatches.positive;
  if (sustainable === intense) {
    return '';
  }
  return sustainable ? 'sustainable' : 'intense';
}

function postingPaceSignal(text: string): 'sustainable' | 'intense' | '' {
  const calmMatches = classifyMatches(text, postingCalmPaceRe);
  const intenseMatches = classifyMatches(text, postingIntensePaceRe);
  const extraIntenseNeg =
    classifyMatches(text, negatedIntenseOnlyRe).negated || postNegatedWeekendRe.test(text);
  const intense = intenseMatches.positive;
  const calm = calmMatches.positive || intenseMatches.negated || extraIntenseNeg;
  if (intense === calm) {
    return '';
  }
  return intense ? 'intense' : 'sustainable';
}

/** Scores explicit company stage and work-pace alignment or conflicts from posting text. */
export function directionAdjustmentsOf(
  posting: { readonly title: string; readonly posting: string },
  preferences?: TriagePreferences,
): {
  readonly delta: number;
  readonly conflict: boolean;
  readonly gaps: ReadonlyArray<string>;
  readonly gapTypes: ReadonlyArray<GapType>;
  readonly note: string;
} {
  if (!preferences) {
    return { delta: 0, conflict: false, gaps: [], gapTypes: [], note: '' };
  }
  const text = `${posting.title}\n${posting.posting}`;
  const gaps: string[] = [];
  const gapTypes: GapType[] = [];
  const notes: string[] = [];
  let delta = 0;
  let stageMatch = false;
  let stageConflict = false;
  const detectedStages = stageSignals
    .filter((item) => classifyMatches(text, item.re).positive)
    .map((item) => item.stage);
  if (preferences.targetStages.length > 0 && detectedStages.length > 0) {
    if (detectedStages.some((stage) => preferences.targetStages.includes(stage))) {
      stageMatch = true;
    } else {
      stageConflict = true;
      delta -= 2;
      gaps.push('Company stage falls outside your preferred target stages.');
      gapTypes.push('other');
      notes.push('outside preferred company stage');
    }
  }
  let paceMatch = false;
  let paceConflict = false;
  const ownerPace = ownerPacePreference(preferences.workPace);
  const postingPace = postingPaceSignal(text);
  if (ownerPace !== '' && postingPace !== '') {
    if (ownerPace === postingPace) {
      paceMatch = true;
    } else {
      paceConflict = true;
      delta -= 2;
      gaps.push('Work pace signals conflict with your preferred work pace.');
      gapTypes.push('other');
      notes.push('conflicting with preferred work pace');
    }
  }
  const conflict = stageConflict || paceConflict;
  if (!conflict && (stageMatch || paceMatch)) {
    delta += 1;
  }
  return { delta, conflict, gaps, gapTypes, note: notes.join(' and ') };
}

export type QuickScoreInput = {
  readonly keep: boolean;
  readonly alignment: number;
  readonly evidence: ReadonlyArray<TechnologyEvidence>;
  readonly preferredTechKeys: ReadonlySet<string>;
  readonly qualifications: ReadonlyArray<FitQualification>;
  readonly level: LevelVerdict | '';
  readonly directionDelta: number;
  readonly directionConflict: boolean;
};

export type QuickScoreResult = {
  readonly score: number;
  readonly cap: number;
  readonly qualCap: number;
  readonly quickCap: number;
  readonly hasDeepStackMatch: boolean;
};

/**
 * Recommendation for a quick screen: never `'Apply'` without deep
 * qualification verification. Off-target roles or roles capped at 4 or below
 * (such as more than half of required qualifications missing) are `'Skip'`;
 * everything else stays `'Maybe'` until deep analysis runs.
 */
export function recommendationOf(score: number, keep: boolean): Recommendation {
  if (!keep || score <= 4) {
    return 'Skip';
  }
  return 'Maybe';
}

function techAdjustmentOf(
  core: ReadonlyArray<TechnologyEvidence>,
  blocked: boolean,
): { readonly delta: number; readonly hasDeepStackMatch: boolean } {
  const deepCount = core.filter((item) => item.level === 'deep').length;
  const provenCount = core.filter(
    (item) => item.level === 'deep' || item.level === 'working',
  ).length;
  const missingCoreCount = core.filter((item) => item.level === 'missing').length;
  const hasDeepStackMatch =
    !blocked && core.length >= 2 && deepCount >= 2 && provenCount / core.length >= 0.75;
  if (hasDeepStackMatch) {
    return { delta: 2, hasDeepStackMatch: true };
  }
  if (
    !blocked &&
    core.length >= 1 &&
    deepCount >= 1 &&
    provenCount / core.length >= 0.5 &&
    missingCoreCount === 0
  ) {
    return { delta: 1, hasDeepStackMatch: false };
  }
  if (core.length >= 1 && provenCount === 0 && missingCoreCount > 0) {
    return { delta: -1, hasDeepStackMatch: false };
  }
  return { delta: 0, hasDeepStackMatch: false };
}

/**
 * Honest quick-screen score:
 * - Job-family alignment alone starts at 6 (not 9) and never emits 9–10.
 * - Technology mention counts (`level: 'mention'`) never raise the score.
 * - Only deep, recent career proficiency with grounded facts raises the score.
 * - Missing required qualifications apply `Qualifications.scoreCapOf` (6 or 4),
 *   the same cap deep ratings enforce.
 */
export function scoreOf(input: QuickScoreInput): QuickScoreResult {
  const qualCap = Qualifications.scoreCapOf(input.qualifications);
  if (!input.keep) {
    const score = clampInt(Math.round(1 + input.alignment * 8), 1, 3);
    return { score, cap: 3, qualCap, quickCap: 3, hasDeepStackMatch: false };
  }
  const base = input.alignment >= strongAlignmentThreshold ? 6 : 5;
  const core = input.evidence.filter((item) => !input.preferredTechKeys.has(item.key));
  const { delta: techDelta, hasDeepStackMatch } = techAdjustmentOf(
    core,
    qualCap < 10 || input.directionConflict,
  );
  const levelDelta = input.level === 'under' || input.level === 'over' ? -1 : 0;
  const rawScore = base + techDelta + levelDelta + input.directionDelta;
  let quickCap = 7;
  if (input.directionConflict) {
    quickCap = 5;
  } else if (hasDeepStackMatch) {
    quickCap = 8;
  }
  const cap = Math.min(qualCap, quickCap);
  const score = clampInt(Math.min(cap, rawScore), 1, 8);
  return { score, cap, qualCap, quickCap, hasDeepStackMatch };
}

/** Grounded gaps discovered deterministically during quick screening. */
export function quickGapsOf(
  evidence: ReadonlyArray<TechnologyEvidence>,
  qualifications: ReadonlyArray<FitQualification>,
): ReadonlyArray<{ readonly text: string; readonly type: GapType }> {
  const gaps: { readonly text: string; readonly type: GapType }[] = [];
  const requiredLines = qualifications.filter((item) => item.kind === 'required');
  for (const item of requiredLines) {
    if (item.status === 'missing') {
      const hasTech = Technologies.findTechnologies([item.text]).length > 0;
      gaps.push({
        text: clipText(`Missing required qualification: ${item.text}`, Jobs.jobsLimits.fitLine),
        type: hasTech ? 'skill' : 'experience',
      });
    }
  }
  const requiredTechKeys = new Set(
    Technologies.findTechnologies(requiredLines.map((item) => item.text)).map((match) => match.key),
  );
  for (const tech of evidence) {
    if (tech.level === 'mention' && requiredTechKeys.has(tech.key)) {
      const countText =
        tech.projectCount === 1 ? '1 project' : `${String(tech.projectCount)} projects`;
      gaps.push({
        text: clipText(
          `${tech.name} is listed on ${countText} without proficiency evidence; run deep analysis to verify.`,
          Jobs.jobsLimits.fitLine,
        ),
        type: 'skill',
      });
    }
  }
  return gaps;
}

/** Builds a non-contradictory human summary for aligned or rejected triage results. */
export function triageSummaryOf(params: {
  readonly keep: boolean;
  readonly confidence: number;
  readonly alignment: number;
  readonly familyLabel: string;
  readonly altProb: number;
  readonly evidence: ReadonlyArray<TechnologyEvidence>;
  readonly qualifications: ReadonlyArray<FitQualification>;
  readonly scoreResult: QuickScoreResult;
  readonly directionNote?: string;
}): string {
  const { evidence, qualifications, scoreResult } = params;
  const proven = evidence.filter(
    (tech) => tech.level === 'deep' || tech.level === 'working',
  ).length;
  const mentions = evidence.filter((tech) => tech.level === 'mention').length;
  const missing = evidence.filter((tech) => tech.level === 'missing').length;
  const techDetails = [
    mentions > 0 ? `${mentions} mention-only` : '',
    missing > 0 ? `${missing} missing` : '',
  ]
    .filter(Boolean)
    .join(', ');
  const techClause =
    evidence.length > 0
      ? `; ${proven} of ${evidence.length} listed technologies have proficiency evidence${techDetails ? ` (${techDetails})` : ''}`
      : '';
  const required = qualifications.filter((item) => item.kind === 'required');
  const reqMissing = required.filter((item) => item.status === 'missing').length;
  const reqFound = required.filter((item) => item.status === 'found').length;
  let qualClause = '';
  if (reqMissing > 0) {
    qualClause = `; ${reqMissing} of ${required.length} required qualifications missing (capped at ${scoreResult.qualCap}/10)`;
  } else if (required.length > 0) {
    qualClause = `; ${reqFound} of ${required.length} required qualifications preliminarily matched`;
  } else if (params.keep) {
    qualClause = '; no qualifications verified yet';
  }
  const conflictClause = params.directionNote ? ` (${params.directionNote})` : '';
  let suffix = `has weak alignment (${Math.round(params.alignment * 100)}%) with your target direction (mixed with ${params.familyLabel})${conflictClause}${techClause}${qualClause}. Run deep analysis for full qualification checks.`;
  if (params.keep) {
    suffix = `aligns with ${params.familyLabel}${conflictClause}${techClause}${qualClause}; capped at Maybe until deep analysis checks full qualifications.`;
  } else if (params.altProb > params.alignment) {
    suffix = `looks closer to ${params.familyLabel} than your target direction${conflictClause}${techClause}${qualClause}. Run deep analysis for full qualification checks.`;
  }
  return clipText(
    `Quick screen (${params.confidence}% confidence): ${suffix}`,
    Jobs.jobsLimits.fitSummary,
  );
}
