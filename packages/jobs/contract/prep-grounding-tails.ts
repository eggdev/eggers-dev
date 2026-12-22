import * as PrepGroundingLex from '@repo/jobs/contract/prep-grounding-lex';
import type { NumberOccurrence } from '@repo/jobs/contract/prep-grounding-lex';
import * as PrepGroundingVerbs from '@repo/jobs/contract/prep-grounding-verbs';
import type { ClauseSpanCache, TailNode } from '@repo/jobs/contract/prep-grounding-verbs';

/**
 * Trailing qualifier attachment and sentence-fronted scope carryover helpers
 * for interview prep and role-problem metric grounding.
 */

export const metricActionVerbRe =
  /\b(?:cut(?:s|ting)?|reduc(?:e|ed|es|ing)|lower(?:ed|s|ing)?|drop(?:ped|s|ping)?|decreas(?:e|ed|es|ing)|shrink(?:s|ing)?|shrank|shrunk|minim(?:ize|ized|es|ing)|eliminat(?:e|ed|es|ing)|slash(?:ed|es|ing)?|halv(?:e|ed|es|ing)|fell|fall(?:s|en|ing)?|increas(?:e|ed|es|ing)|rais(?:e|ed|es|ing)|grow(?:s|n|ing)?|grew|boost(?:ed|s|ing)?|expand(?:ed|s|ing)?|maxim(?:ize|ized|es|ing)|doubl(?:e|ed|es|ing)|tripl(?:e|ed|es|ing)|achiev(?:e|ed|es|ing)|sav(?:e|ed|es|ing)|improv(?:e|ed|es|ing)|optim(?:ize|ized|es|ing)|scal(?:e|ed|es|ing)|handl(?:e|ed|es|ing)|process(?:ed|es|ing)?|ran|run(?:s|ning)?|serv(?:e|ed|es|ing)|reach(?:ed|es|ing)?|deliv(?:er|ered|ering)|maintain(?:ed|s|ing)?|manag(?:e|ed|s|ing)|led|drove|driv(?:e|en|es|ing)|creat(?:e|ed|es|ing)|add(?:ed|s|ing)?|remov(?:e|ed|es|ing)|fix(?:ed|es|ing)?|mov(?:e|ed|es|ing)|built|build(?:s|ing)?|ship(?:ped|s|ping)?|kept|keep(?:s|ing)?|caus(?:e|ed|es|ing)|prevent(?:ed|s|ing)?|avoid(?:ed|s|ing)?)\b/iu;

export const frontedPrepClauseRe = /^\s*(?:in|for|at|during|across|within|on|from|under|over)\b/iu;
const contPrepLeadRe =
  /^\s*(?:in|for|at|during|across|within|on|from|under|over|with|via|using|through|throughout|spanning|covering|supporting|including|totaling|totalling|among|between|per|by)\b/iu;
export const finiteClauseVerbRe =
  /\b(?:is|are|was|were|be|been|being|am|has|have|had|do|does|did|will|would|can|could|may|might|shall|should|must|became|becomes|remain(?:s|ed)?|seem(?:s|ed)?|appear(?:s|ed)?|grew|rose|fell|dropped|jumped|climbed|stayed|kept|hit|reached|exceeded|surpassed)\b/iu;

export type StemSet = ReadonlySet<string>;

export type ParsedClause = {
  readonly clause: string;
  readonly sep: string;
  readonly inParen: boolean;
  readonly parenHasMetric: boolean;
  readonly occs: ReadonlyArray<NumberOccurrence>;
  readonly stems: StemSet;
};

export type GroupedOccurrence = NumberOccurrence & {
  readonly groupId: number;
  readonly extraTail?: StemSet;
};

export type MutableGroupedOccurrence = Omit<GroupedOccurrence, 'tailStems' | 'extraTail'> & {
  readonly tailStems: Set<string>;
  extraTail?: StemSet;
  tailNode?: TailNode;
};

export type SentenceScopeState = {
  carry: Set<string>;
  carrySealed: boolean;
  carryIsPrep: boolean;
  carryHasVerb: boolean;
  yearCarry: Set<string>;
  activeScope: Set<string>;
  scopePending: boolean;
  scopeOnce: boolean;
  sentenceSubjects: StemSet;
  prevHadOccs: boolean;
  prevClauseStart: number;
  curGroupId: number;
  frontedGroupId: number;
  frontedSepSeen: boolean;
  chainClauseStart: number;
  chainUntil: [number, number];
  chainVal: [boolean, boolean];
  chainSawMetric: [boolean, boolean];
  readonly span: ClauseSpanCache;
};

export function unionStems(a: StemSet, b: StemSet): StemSet {
  if (b.size === 0) {
    return a;
  }
  return a.size === 0 ? b : new Set([...a, ...b]);
}

export function qualKindOf(tok: string): '' | 'period' | 'region' {
  if (!PrepGroundingLex.isShortOrPeriodQualifier(tok)) {
    return '';
  }
  return PrepGroundingLex.isQualifierStem(tok) || /\d/u.test(tok) ? 'period' : 'region';
}

export const scopeForNonQualPart = (activeScope: Set<string>, partStems: StemSet): Set<string> => {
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
};

const contNumLeadRe =
  /^\s*(?:(?:all|both|every|each|total|about|around|approx(?:imately)?|nearly|almost|roughly|over|under|up\s+to|at\s+least|at\s+most|more\s+than|less\s+than)\s+)?\d/iu;

export const unitTagsOf = (occ: NumberOccurrence): ReadonlyArray<string> =>
  [...occ.aliasPairs, ...occ.nounPairs].map((pair) => pair.split('|')[1] ?? '').filter(Boolean);

function hasQualOrUnitConflict(
  part: ParsedClause,
  span: ClauseSpanCache,
  checkUnits: boolean,
): boolean {
  if (
    checkUnits &&
    part.occs.some(
      (occ) => occ.qualifier === undefined && unitTagsOf(occ).some((u) => span.units.has(u)),
    )
  ) {
    return true;
  }
  return (
    span.quals.size > 0 &&
    (['period', 'region'] as const).some(
      (kind) =>
        [...span.quals].some((s) => qualKindOf(s) === kind) &&
        [...part.stems].some((s) => qualKindOf(s) === kind && !span.quals.has(s)),
    )
  );
}

export const frontedBridgeSepRe =
  /^(?:and|or|nor|&|\+|\/|along\s+with|as\s+well\s+as|together\s+with|in\s+addition\s+to|coupled\s+with|combined\s+with|plus|alongside|besides|also|then|still|even|furthermore|moreover|additionally|meanwhile|simultaneously|concurrently)$/iu;
export const intraAdvSepRe =
  /^(?:also|then|still|even|furthermore|moreover|additionally|meanwhile|simultaneously|concurrently)$/iu;
const rangeToRelRe = /\b(?:down\s+to|up\s+to|to)\b/iu;
const rangeFromRelRe = /\bfrom\b/iu;
const rangeWordExpr =
  '\\b(?:cut(?:ting)?|drop(?:ped|ping)?|reduction|reduc(?:ed|ing)|decrease|decreas(?:ed|ing)|decline|fall(?:ing)?|dip|improvement|improv(?:ed|ing)|change|chang(?:ed|ing)|move|mov(?:ed|ing)|shift(?:ed|ing)?|swing|jump(?:ing)?|gain|boost(?:ed|ing)?|rise|rising|increase|increas(?:ed|ing)|spike|delta|savings?|lower(?:ed|ing)|slash(?:ed|ing)|trim(?:med|ming)|par(?:ed|ing)|halv(?:ed|ing)|shrunk|shrinking|narrow(?:ed|ing)|compress(?:ed|ing)|brought|bring(?:ing)?|optimiz(?:ed|ing)|accelerat(?:ed|ing)|rais(?:ed|ing)|grown|growing|expand(?:ed|ing)|doubl(?:ed|ing)|tripl(?:ed|ing)|lift(?:ed|ing)|push(?:ed|ing)|pull(?:ed|ing)|driven|driv(?:ing)?|taken|taking|coming|going|climbing|starting|ending|reaching|hitting|down|up|back)\\b';
const rangeWordRe = new RegExp(rangeWordExpr, 'iu');
const rangeWordGlobalRe = new RegExp(rangeWordExpr, 'giu');
const rangeAdvGlobalRe = /\b(?!(?:early|daily|weekly|monthly|yearly|quarterly)\b)[a-z'’-]+ly\b/giu;
export const coordScopeSepRe =
  /^(?:and|or|&|\+|\/|along\s+with|as\s+well\s+as|together\s+with|in\s+addition\s+to|coupled\s+with|combined\s+with|plus|alongside|also|additionally|furthermore|moreover|besides)$/iu;
const scopePrepBeforeNumRe =
  /\b(?:across|in|at|on|for|over|under|with|within|through|throughout|via|using|per|among|between|during)\s*$/iu;
const prefixBeforeNum = (clause: string): string =>
  clause.split(/\d{1,12}(?:[.,]\d{1,12}){0,4}/u, 1)[0] ?? '';

function matchesRangeLead(clause: string, prevSubjs: ReadonlySet<string>, relRe: RegExp): boolean {
  const beforeNum = prefixBeforeNum(clause);
  const hit = relRe.exec(beforeNum);
  if (!hit) {
    return false;
  }
  const prefix = beforeNum.slice(0, hit.index).trim();
  if (prefix === '') {
    return true;
  }
  const words = prefix.split(/\s+/u);
  if (words.length > 8 || !rangeWordRe.test(prefix)) {
    return false;
  }
  const stripped = prefix.replaceAll(rangeWordGlobalRe, ' ').replaceAll(rangeAdvGlobalRe, ' ');
  const stems = PrepGroundingLex.clauseSubjectStemsOf(stripped);
  return [...stems].every((s) => prevSubjs.has(s));
}

function isRangeContinuation(part: ParsedClause, span: ClauseSpanCache): boolean {
  const curHasFrom = part.occs.some((o) => o.qualifier === undefined && o.rel === 'from');
  const curHasTo = part.occs.some((o) => o.qualifier === undefined && o.rel === 'to');
  return (
    (span.hasFrom &&
      !span.hasTo &&
      !curHasFrom &&
      matchesRangeLead(part.clause, span.subjs, rangeToRelRe)) ||
    (!span.hasFrom &&
      !curHasTo &&
      span.allowsFrom &&
      matchesRangeLead(part.clause, span.subjs, rangeFromRelRe))
  );
}

export function isMetricContinuation(
  part: ParsedClause,
  state: SentenceScopeState,
  out: ReadonlyArray<MutableGroupedOccurrence>,
  prevHadOccs: boolean,
  forceCheckUnits = false,
): boolean {
  if (
    !prevHadOccs ||
    state.prevClauseStart < 0 ||
    (!PrepGroundingVerbs.contDelimSepRe.test(part.sep) && !coordScopeSepRe.test(part.sep)) ||
    finiteClauseVerbRe.test(part.clause)
  ) {
    return false;
  }
  PrepGroundingVerbs.syncClauseSpan(
    state.span,
    out,
    Math.max(0, state.prevClauseStart),
    qualKindOf,
    unitTagsOf,
  );
  const rangeCont = isRangeContinuation(part, state.span);
  if (!rangeCont && metricActionVerbRe.test(part.clause)) {
    return false;
  }
  const parenSep = /[([]/u.test(part.sep);
  const scopePrepLead =
    state.span.hasTail && scopePrepBeforeNumRe.test(prefixBeforeNum(part.clause));
  const hasLead =
    parenSep ||
    rangeCont ||
    contPrepLeadRe.test(part.clause) ||
    contNumLeadRe.test(part.clause) ||
    scopePrepLead;
  return hasLead && !hasQualOrUnitConflict(part, state.span, forceCheckUnits || !rangeCont);
}

function commaChainFeedsNextMetric(
  parsed: ReadonlyArray<ParsedClause>,
  idx: number,
  out: ReadonlyArray<MutableGroupedOccurrence>,
  state: SentenceScopeState,
): boolean {
  const slot = PrepGroundingVerbs.isSubjectNpLead(parsed[idx]?.clause ?? '') ? 1 : 0;
  if (idx < state.chainUntil[slot] && state.chainClauseStart === state.prevClauseStart) {
    return state.chainVal[slot];
  }
  let result = false;
  let sawMetric = false;
  let k = idx + 1;
  for (; k < parsed.length; k += 1) {
    const next = parsed[k];
    if (!next || (next.occs.length === 0 && next.stems.size === 0 && next.clause.trim() === '')) {
      continue;
    }
    if (!PrepGroundingVerbs.isFrontedSepLink(next.sep, frontedBridgeSepRe, slot === 1)) {
      break;
    }
    const prevStart = state.prevClauseStart;
    const hasActionOrFinite =
      metricActionVerbRe.test(next.clause) || finiteClauseVerbRe.test(next.clause);
    if (hasActionOrFinite) {
      result = true;
      break;
    }
    if (next.occs.some((o) => o.qualifier === undefined)) {
      sawMetric = true;
      if (!isMetricContinuation(next, state, out, prevStart >= 0, true)) {
        result = true;
        break;
      }
    }
  }
  if (state.chainClauseStart !== state.prevClauseStart) {
    state.chainClauseStart = state.prevClauseStart;
    state.chainUntil = [-1, -1];
  }
  state.chainUntil[slot] = k;
  state.chainVal[slot] = result;
  state.chainSawMetric[slot] = sawMetric;
  return result;
}

const isInlineParenSep = (part: ParsedClause): boolean =>
  (part.inParen && !PrepGroundingVerbs.parenBreakSepRe.test(part.sep)) || /^[([]+$/u.test(part.sep);

function trailingModifierStems(
  part: ParsedClause,
  feedsNextMetric: boolean,
  qualOnly: boolean,
  prevHasTail: boolean,
): StemSet {
  if ((part.occs.length > 0 && !qualOnly) || metricActionVerbRe.test(part.clause)) {
    return new Set();
  }
  const noFinite = !finiteClauseVerbRe.test(part.clause);
  const hasContLead = contPrepLeadRe.test(part.clause);
  const smallBareTail = part.stems.size > 0 && part.stems.size <= 4 && noFinite;
  const inlineParen = noFinite && isInlineParenSep(part);
  const nonFeedTail =
    !feedsNextMetric &&
    (/[([]/u.test(part.sep) ||
      (PrepGroundingVerbs.trailSepRe.test(part.sep) &&
        (hasContLead || qualOnly || smallBareTail)) ||
      (coordScopeSepRe.test(part.sep) && (prevHasTail || hasContLead) && smallBareTail));
  if (!inlineParen && !nonFeedTail) {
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

const addTailStemSet = (dst: Set<string>, src: Iterable<string>): void => {
  for (const s of src) {
    dst.add(s);
  }
};

export function applyTrailingTail(
  parsed: ReadonlyArray<ParsedClause>,
  idx: number,
  state: SentenceScopeState,
  out: ReadonlyArray<MutableGroupedOccurrence>,
): { readonly qualOnly: boolean; readonly absorbed: boolean } {
  const part = parsed[idx];
  const qualOnly =
    part !== undefined &&
    part.occs.length > 0 &&
    part.occs.every((occ) => occ.qualifier !== undefined);
  if (!part || !state.prevHadOccs || out.length === 0) {
    return { qualOnly, absorbed: false };
  }
  const start = Math.max(0, state.prevClauseStart >= 0 ? state.prevClauseStart : out.length - 1);
  PrepGroundingVerbs.syncClauseSpan(state.span, out, start, qualKindOf, unitTagsOf);
  const prevHasTail = state.span.hasTail;
  const extra = trailingModifierStems(
    part,
    commaChainFeedsNextMetric(parsed, idx, out, state),
    qualOnly,
    prevHasTail,
  );
  if (extra.size === 0) {
    return { qualOnly, absorbed: false };
  }
  const { attached, qualsChanged } = PrepGroundingVerbs.appendSpanTail(
    state.span,
    out,
    start,
    out.length,
    extra,
    qualKindOf,
  );
  if (!prevHasTail || qualsChanged) {
    for (const s of [0, 1] as const) {
      if (state.chainSawMetric[s]) {
        state.chainUntil[s] = -1;
      }
    }
  }
  if (attached && state.scopePending) {
    addTailStemSet(state.activeScope, extra);
  }
  return { qualOnly, absorbed: attached };
}

export function propagateContinuationTail(
  state: SentenceScopeState,
  out: ReadonlyArray<MutableGroupedOccurrence>,
  prevClauseStart: number,
  clauseStart: number,
  prefixStems: StemSet = new Set(),
): void {
  const tail = new Set<string>(prefixStems);
  for (let k = clauseStart; k < out.length; k += 1) {
    const occ = out[k];
    if (occ && occ.qualifier === undefined) {
      addTailStemSet(tail, occ.tailStems);
    }
  }
  if (tail.size === 0) {
    return;
  }
  const start = Math.max(0, prevClauseStart);
  PrepGroundingVerbs.syncClauseSpan(state.span, out, start, qualKindOf, unitTagsOf);
  const { qualsChanged } = PrepGroundingVerbs.appendSpanTail(
    state.span,
    out,
    start,
    clauseStart,
    tail,
    qualKindOf,
  );
  if (qualsChanged) {
    for (const s of [0, 1] as const) {
      if (state.chainSawMetric[s]) {
        state.chainUntil[s] = -1;
      }
    }
  }
}
