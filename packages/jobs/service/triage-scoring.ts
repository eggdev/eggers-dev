import type { CompanyStage } from '@repo/jobs/contract/career-direction';
import type { GapType, LevelVerdict } from '@repo/jobs/contract/fit-checks';
import { jobsLimits } from '@repo/jobs/contract/jobs';
import type { Recommendation } from '@repo/jobs/contract/jobs';
import type { PreferenceLists } from '@repo/jobs/contract/preferences';
import {
  createClauseNegMatcher,
  splitKeepingAdverbialYet,
} from '@repo/jobs/contract/prep-grounding-polarity';
import type { NegMatcherSpec } from '@repo/jobs/contract/prep-grounding-polarity';
import type { FitTechnology } from '@repo/jobs/repo/schema';

const applyAlignmentThreshold = 0.65;

const encoder = new TextEncoder();

export function fnv1aHex(input: string): string {
  let hash = 14_695_981_039_346_656_037n;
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
const optAdv = String.raw`(?:[a-z'’-]+ly\s+|(?:still|also|just|yet|almost|often|always|be|been)\s+)?`;
const stickyImmediateNegRe =
  /\s*(?:not|never)\s+(?:offered|available|provided|supported|guaranteed|expected|required|possible|realistic|standard|typical|the\s+norm)\b/iuy;
const optPaceHedge = String.raw`(?:(?:as\s+(?:of\s+)?yet|as\s+of\s+now|so\s+far|for\s+now|to\s+date|until\s+now|up\s+to\s+now|at\s+(?:present|this\s+(?:point|stage|time|moment)|the\s+moment)|right\s+now|even\s+now)\s+)?`;
const trailingCopulaPaceGlobalRe = new RegExp(
  String.raw`\b(?:(?:is|are|was|were|will|would|may|might|can|could|should|has|have|had|does|do|did)\s+${optPaceHedge}${optAdv}${optAdv}(?:not|never|rarely|hardly|no\s+longer|yet\s+to)|isn['’]t|aren['’]t|wasn['’]t|weren['’]t|won['’]t|wouldn['’]t|can['’]t|cannot|shouldn['’]t|couldn['’]t|mustn['’]t|doesn['’]t|don['’]t|didn['’]t|haven['’]t|hasn['’]t|hadn['’]t)\b`,
  'giu',
);
const paceSubordinatorRe =
  /\b(?:that|which|who|whom|whose|where|when|because|since|so|if|unless|until|before|after)\b/iu;
const pacePositiveVerbGlobalRe =
  /\b(?:offer\w*|expect\w*|requir\w*|provid\w*|guarante\w*|support\w*|prefer\w*|want\w*|have|has|build\w*|run\w*|enjoy\w*|valu\w*)\b/giu;
const paceNegSpec: NegMatcherSpec = {
  negRe: paceNegationRe,
  trailRe: trailingCopulaPaceGlobalRe,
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
    if (hasNeg && !paceFiniteVerbRe.test(bareHead)) {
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
  const out: Array<string> = [];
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
  splitKeepingAdverbialYet(text, paceHardSplitRe).flatMap((seg) => splitCommaPace(seg));

function classifyMatches(
  text: string,
  pattern: RegExp,
): { readonly positive: boolean; readonly negated: boolean } {
  let positive = false;
  let negated = false;
  for (const seg of splitPaceClauses(text)) {
    let isNeg: ((start: number, end: number) => boolean) | undefined;
    for (const match of seg.matchAll(new RegExp(pattern.source, 'giu'))) {
      isNeg ??= createClauseNegMatcher(seg, paceNegSpec);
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
  const gaps: Array<string> = [];
  const gapTypes: Array<GapType> = [];
  const notes: Array<string> = [];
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

export function recommendationOf(
  score: number,
  alignment: number,
  level: LevelVerdict | '',
  conflict = false,
): Recommendation {
  if (!conflict && score >= 7 && alignment >= applyAlignmentThreshold && level !== 'under') {
    return 'Apply';
  }
  if (score >= 5) {
    return 'Maybe';
  }
  return 'Skip';
}

export function scoreOf(
  alignment: number,
  technologies: ReadonlyArray<FitTechnology>,
  level: LevelVerdict | '',
  directionDelta = 0,
): number {
  let rawScore = Math.round(4 + alignment * 5);
  if (technologies.length >= 2) {
    const matched = technologies.filter((tech) => tech.count > 0).length;
    if (matched / technologies.length >= 0.5) {
      rawScore += 1;
    } else if (technologies.length >= 3 && matched === 0) {
      rawScore -= 1;
    }
  }
  const levelAdjusted = level === 'under' || level === 'over' ? rawScore - 1 : rawScore;
  return levelAdjusted + directionDelta;
}

/** Builds a non-contradictory human summary for aligned or rejected triage results. */
export function triageSummaryOf(
  keep: boolean,
  confidence: number,
  alignment: number,
  familyLabel: string,
  altProb: number,
  technologies: ReadonlyArray<FitTechnology>,
  directionNote = '',
): string {
  const matched = technologies.filter((tech) => tech.count > 0).length;
  const techClause =
    technologies.length > 0
      ? `; ${matched} of ${technologies.length} listed technologies match your bank`
      : '';
  const conflictClause = directionNote ? ` (${directionNote})` : '';
  let suffix = `has weak alignment (${Math.round(alignment * 100)}%) with your target direction (mixed with ${familyLabel})${conflictClause}${techClause}. Run deep analysis if you want full qualification checks.`;
  if (keep) {
    suffix = `aligns with ${familyLabel}${conflictClause}${techClause}. Run deep analysis for full qualification checks.`;
  } else if (altProb > alignment) {
    suffix = `looks closer to ${familyLabel} than your target direction${conflictClause}${techClause}. Run deep analysis if you want full qualification checks.`;
  }
  return clipText(`Quick screen (${confidence}% confidence): ${suffix}`, jobsLimits.fitSummary);
}
