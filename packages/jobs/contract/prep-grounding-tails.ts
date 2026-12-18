import { isQualifierStem, isShortOrPeriodQualifier } from '@repo/jobs/contract/prep-grounding-lex';
import type { NumberOccurrence } from '@repo/jobs/contract/prep-grounding-lex';

/**
 * Trailing qualifier attachment and sentence-fronted scope carryover helpers
 * for interview prep and role-problem metric grounding.
 */

export const metricActionVerbRe =
  /\b(?:cut(?:s|ting)?|reduc(?:e|ed|es|ing)|lower(?:ed|s|ing)?|drop(?:ped|s|ping)?|decreas(?:e|ed|es|ing)|shrink(?:s|ing)?|shrank|shrunk|minim(?:ize|ized|es|ing)|eliminat(?:e|ed|es|ing)|slash(?:ed|es|ing)?|halv(?:e|ed|es|ing)|fell|fall(?:s|en|ing)?|increas(?:e|ed|es|ing)|rais(?:e|ed|es|ing)|grow(?:s|n|ing)?|grew|boost(?:ed|s|ing)?|expand(?:ed|s|ing)?|maxim(?:ize|ized|es|ing)|doubl(?:e|ed|es|ing)|tripl(?:e|ed|es|ing)|achiev(?:e|ed|es|ing)|sav(?:e|ed|es|ing)|improv(?:e|ed|es|ing)|optim(?:ize|ized|es|ing)|scal(?:e|ed|es|ing)|handl(?:e|ed|es|ing)|process(?:ed|es|ing)?|ran|run(?:s|ning)?|serv(?:e|ed|es|ing)|reach(?:ed|es|ing)?|deliv(?:er|ered|ering)|maintain(?:ed|s|ing)?|manag(?:e|ed|s|ing)|led|drove|driv(?:e|en|es|ing)|creat(?:e|ed|es|ing)|add(?:ed|s|ing)?|remov(?:e|ed|es|ing)|fix(?:ed|es|ing)?|mov(?:e|ed|es|ing)|built|build(?:s|ing)?|ship(?:ped|s|ping)?|kept|keep(?:s|ing)?|caus(?:e|ed|es|ing)|prevent(?:ed|s|ing)?|avoid(?:ed|s|ing)?)\b/iu;

const frontedPrepClauseRe = /^\s*(?:in|for|at|during|across|within|on|from|under|over)\b/iu;
const contPrepLeadRe =
  /^\s*(?:in|for|at|during|across|within|on|from|under|over|with|via|using|through|throughout|spanning|covering|supporting|including|totaling|totalling|among|between|per|by)\b/iu;
const finiteClauseVerbRe =
  /\b(?:is|are|was|were|be|been|being|am|has|have|had|do|does|did|will|would|can|could|may|might|shall|should|must|became|becomes|remain(?:s|ed)?|seem(?:s|ed)?|appear(?:s|ed)?|grew|rose|fell|dropped|jumped|climbed|stayed|kept|hit|reached|exceeded|surpassed)\b/iu;

export type StemSet = ReadonlySet<string>;

export type ParsedClause = {
  readonly clause: string;
  readonly sep: string;
  readonly occs: ReadonlyArray<NumberOccurrence>;
  readonly stems: StemSet;
};

export type GroupedOccurrence = NumberOccurrence & {
  readonly groupId: number;
};

export type SentenceScopeState = {
  carry: StemSet;
  carryIsPrep: boolean;
  yearCarry: StemSet;
  activeScope: StemSet;
  scopePending: boolean;
  sentenceSubjects: StemSet;
  prevHadOccs: boolean;
  prevClauseStart: number;
  curGroupId: number;
};

export function unionStems(a: StemSet, b: StemSet): StemSet {
  if (b.size === 0) {
    return a;
  }
  return a.size === 0 ? b : new Set([...a, ...b]);
}

export function qualKindOf(tok: string): '' | 'period' | 'region' {
  if (!isShortOrPeriodQualifier(tok)) {
    return '';
  }
  return isQualifierStem(tok) || /\d/u.test(tok) ? 'period' : 'region';
}

export function scopeForNonQualPart(activeScope: StemSet, partStems: StemSet): StemSet {
  if (activeScope.size === 0) {
    return activeScope;
  }
  for (const kind of ['period', 'region'] as const) {
    const scopeHasKind = [...activeScope].some((s) => qualKindOf(s) === kind);
    const partHasNew = [...partStems].some((s) => qualKindOf(s) === kind && !activeScope.has(s));
    if (scopeHasKind && partHasNew) {
      return new Set();
    }
  }
  return activeScope;
}

const isFrontedScopeClause = (
  part: ParsedClause,
  idx: number,
  nextNonEmpty: ParsedClause | undefined,
): boolean =>
  part.occs.length === 0 &&
  part.stems.size > 0 &&
  !metricActionVerbRe.test(part.clause) &&
  !finiteClauseVerbRe.test(part.clause) &&
  (frontedPrepClauseRe.test(part.clause) || (idx === 0 && part.stems.size <= 3)) &&
  nextNonEmpty !== undefined &&
  /^[,:]$/u.test(nextNonEmpty.sep);

const trailSepRe = /^[)\]]*(?:[,–—:/|]|-{1,2})$|^[)\]]+$/u;
const contNumLeadRe =
  /^\s*(?:(?:all|both|every|each|total|about|around|approx(?:imately)?|nearly|almost|roughly|over|under|up\s+to|at\s+least|at\s+most|more\s+than|less\s+than)\s+)?\d/iu;

export const unitTagsOf = (occ: NumberOccurrence): ReadonlyArray<string> =>
  [...occ.aliasPairs, ...occ.nounPairs].map((pair) => pair.split('|')[1] ?? '').filter(Boolean);

function hasQualOrUnitConflict(
  part: ParsedClause,
  out: ReadonlyArray<NumberOccurrence>,
  prevClauseStart: number,
  checkUnits: boolean,
): boolean {
  const prevQuals = new Set<string>();
  const prevUnits = new Set<string>();
  for (const occ of out.slice(Math.max(0, prevClauseStart))) {
    if (occ.qualifier !== undefined) {
      continue;
    }
    for (const s of [...occ.subjectStems, ...occ.tailStems]) {
      if (qualKindOf(s) !== '') {
        prevQuals.add(s);
      }
    }
    if (checkUnits) {
      for (const u of unitTagsOf(occ)) {
        prevUnits.add(u);
      }
    }
  }
  if (
    checkUnits &&
    part.occs.some(
      (occ) => occ.qualifier === undefined && unitTagsOf(occ).some((u) => prevUnits.has(u)),
    )
  ) {
    return true;
  }
  return (
    prevQuals.size > 0 &&
    (['period', 'region'] as const).some(
      (kind) =>
        [...prevQuals].some((s) => qualKindOf(s) === kind) &&
        [...part.stems].some((s) => qualKindOf(s) === kind && !prevQuals.has(s)),
    )
  );
}

const rangeToLeadRe = /^\s*(?:down\s+to|up\s+to|to)\b/iu;
const rangeFromLeadRe = /^\s*from\b/iu;
const coordScopeSepRe =
  /^(?:and|or|&|\+|along\s+with|as\s+well\s+as|together\s+with|plus|alongside)$/iu;
const scopePrepBeforeNumRe =
  /\b(?:across|in|at|on|for|over|under|with|within|through|throughout|via|using|per|among|between|during)\s*$/iu;
const prefixBeforeNum = (clause: string): string =>
  clause.split(/\d{1,12}(?:[.,]\d{1,12}){0,4}/u, 1)[0] ?? '';

function isRangeContinuation(
  part: ParsedClause,
  out: ReadonlyArray<NumberOccurrence>,
  prevClauseStart: number,
): boolean {
  const prevOccs = out
    .slice(Math.max(0, prevClauseStart))
    .filter((occ) => occ.qualifier === undefined);
  const curOccs = part.occs.filter((occ) => occ.qualifier === undefined);
  const prevHasFrom = prevOccs.some((o) => o.rel === 'from');
  const prevHasTo = prevOccs.some((o) => o.rel === 'to');
  const curHasFrom = curOccs.some((o) => o.rel === 'from');
  const curHasTo = curOccs.some((o) => o.rel === 'to');
  return (
    (rangeToLeadRe.test(part.clause) && prevHasFrom && !prevHasTo && !curHasFrom) ||
    (rangeFromLeadRe.test(part.clause) &&
      !prevHasFrom &&
      !curHasTo &&
      prevOccs.some((o) => o.rel === 'to' || o.rel === 'at' || o.rel === ''))
  );
}

export function isMetricContinuation(
  part: ParsedClause,
  prevHadOccs: boolean,
  out: ReadonlyArray<NumberOccurrence>,
  prevClauseStart: number,
  forceCheckUnits = false,
): boolean {
  if (
    !prevHadOccs ||
    prevClauseStart < 0 ||
    (!/^[,()[\]–—:/|-]+$/u.test(part.sep) && !coordScopeSepRe.test(part.sep)) ||
    metricActionVerbRe.test(part.clause) ||
    finiteClauseVerbRe.test(part.clause)
  ) {
    return false;
  }
  const parenSep = /[([]/u.test(part.sep);
  const rangeCont = isRangeContinuation(part, out, prevClauseStart);
  const prevHasTail = out
    .slice(Math.max(0, prevClauseStart))
    .some((occ) => occ.qualifier === undefined && occ.tailStems.size > 0);
  const scopePrepLead = prevHasTail && scopePrepBeforeNumRe.test(prefixBeforeNum(part.clause));
  const hasLead =
    parenSep ||
    rangeCont ||
    contPrepLeadRe.test(part.clause) ||
    contNumLeadRe.test(part.clause) ||
    scopePrepLead;
  return (
    hasLead && !hasQualOrUnitConflict(part, out, prevClauseStart, forceCheckUnits || !rangeCont)
  );
}

function commaChainFeedsNextMetric(
  parsed: ReadonlyArray<ParsedClause>,
  idx: number,
  out: ReadonlyArray<NumberOccurrence>,
  prevClauseStart: number,
): boolean {
  for (const next of parsed.slice(idx + 1)) {
    if (next.occs.length === 0 && next.stems.size === 0 && next.clause.trim() === '') {
      continue;
    }
    if (!/^[,:]$/u.test(next.sep)) {
      return false;
    }
    const hasActionOrFinite =
      metricActionVerbRe.test(next.clause) || finiteClauseVerbRe.test(next.clause);
    if (
      hasActionOrFinite ||
      (next.occs.some((o) => o.qualifier === undefined) &&
        !isMetricContinuation(next, prevClauseStart >= 0, out, prevClauseStart, true))
    ) {
      return true;
    }
  }
  return false;
}

function trailingModifierStems(
  part: ParsedClause,
  feedsNextMetric: boolean,
  qualOnly: boolean,
  prevHasTail: boolean,
): StemSet {
  if ((part.occs.length > 0 && !qualOnly) || metricActionVerbRe.test(part.clause)) {
    return new Set();
  }
  const parenSep = /[([]/u.test(part.sep) && !feedsNextMetric;
  const smallBareTail =
    part.stems.size > 0 && part.stems.size <= 4 && !finiteClauseVerbRe.test(part.clause);
  const commaOrDashSep =
    trailSepRe.test(part.sep) &&
    (contPrepLeadRe.test(part.clause) || qualOnly || smallBareTail) &&
    !feedsNextMetric;
  const coordTailSep =
    coordScopeSepRe.test(part.sep) &&
    (prevHasTail || contPrepLeadRe.test(part.clause)) &&
    smallBareTail &&
    !feedsNextMetric;
  if (!parenSep && !commaOrDashSep && !coordTailSep) {
    return new Set();
  }
  if (!qualOnly) {
    return part.stems;
  }
  return new Set([
    ...part.stems,
    ...part.occs.flatMap((occ) => (occ.qualifier ? [occ.qualifier] : [])),
  ]);
}

export function applyTrailingTail(
  parsed: ReadonlyArray<ParsedClause>,
  idx: number,
  prevHadOccs: boolean,
  prevClauseStart: number,
  out: Array<NumberOccurrence>,
): { readonly qualOnly: boolean; readonly absorbed: boolean } {
  const part = parsed[idx];
  const qualOnly =
    part !== undefined &&
    part.occs.length > 0 &&
    part.occs.every((occ) => occ.qualifier !== undefined);
  if (!part || !prevHadOccs || out.length === 0) {
    return { qualOnly, absorbed: false };
  }
  const start = Math.max(0, prevClauseStart >= 0 ? prevClauseStart : out.length - 1);
  const prevHasTail = out
    .slice(start)
    .some((occ) => occ.qualifier === undefined && occ.tailStems.size > 0);
  const extra = trailingModifierStems(
    part,
    commaChainFeedsNextMetric(parsed, idx, out, prevClauseStart),
    qualOnly,
    prevHasTail,
  );
  if (extra.size === 0) {
    return { qualOnly, absorbed: false };
  }
  let attached = false;
  for (let k = start; k < out.length; k += 1) {
    const occ = out[k];
    if (occ && occ.qualifier === undefined) {
      out[k] = { ...occ, tailStems: unionStems(occ.tailStems, extra) };
      attached = true;
    }
  }
  return { qualOnly, absorbed: attached };
}

export function assignGroupId(
  state: SentenceScopeState,
  absorbed: boolean,
  qualOnly: boolean,
  cont: boolean,
  groupSeq: { next: number },
): number {
  const reuse = qualOnly
    ? state.curGroupId >= 0
    : cont && state.prevClauseStart >= 0 && state.curGroupId >= 0;
  if (!absorbed && !reuse) {
    state.curGroupId = groupSeq.next++;
  }
  return state.curGroupId >= 0 ? state.curGroupId : groupSeq.next++;
}

export function propagateContinuationTail(
  out: Array<NumberOccurrence>,
  prevClauseStart: number,
  clauseStart: number,
  prefixStems: StemSet = new Set(),
): void {
  let tail: StemSet = prefixStems;
  for (let k = clauseStart; k < out.length; k += 1) {
    const occ = out[k];
    if (occ && occ.qualifier === undefined) {
      tail = unionStems(tail, occ.tailStems);
    }
  }
  if (tail.size === 0) {
    return;
  }
  for (let k = Math.max(0, prevClauseStart); k < clauseStart; k += 1) {
    const occ = out[k];
    if (occ && occ.qualifier === undefined) {
      out[k] = { ...occ, tailStems: unionStems(occ.tailStems, tail) };
    }
  }
}

export function applyEmptyScopePart(
  state: SentenceScopeState,
  part: ParsedClause,
  idx: number,
  nextNonEmpty: ParsedClause | undefined,
  absorbed: boolean,
): void {
  if (
    !absorbed &&
    state.prevHadOccs &&
    part.stems.size === 0 &&
    part.clause.trim() === '' &&
    trailSepRe.test(part.sep)
  ) {
    return;
  }
  state.prevHadOccs = absorbed;
  if (absorbed) {
    return;
  }
  state.prevClauseStart = -1;
  state.curGroupId = -1;
  state.carry = new Set([...state.carry, ...part.stems]);
  state.carryIsPrep ||=
    frontedPrepClauseRe.test(part.clause) && !metricActionVerbRe.test(part.clause);
  state.sentenceSubjects = part.stems.size > 0 ? state.carry : state.sentenceSubjects;
  if (isFrontedScopeClause(part, idx, nextNonEmpty)) {
    state.activeScope =
      state.scopePending && /^[,:]$/u.test(part.sep)
        ? unionStems(state.activeScope, part.stems)
        : part.stems;
    state.scopePending = true;
  } else if (part.stems.size > 0) {
    state.activeScope = new Set();
    state.scopePending = false;
  }
}
