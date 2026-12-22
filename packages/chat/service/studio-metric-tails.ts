import * as StudioMetricLex from '@repo/chat/service/studio-metric-lex';
import type { ChatOccurrence } from '@repo/chat/service/studio-metric-lex';
import * as StudioMetricVerbs from '@repo/chat/service/studio-metric-verbs';
import type { ChatClauseSpanCache, ChatTailNode } from '@repo/chat/service/studio-metric-verbs';

/**
 * Trailing qualifier attachment and sentence-fronted scope carryover helpers
 * for Studio chat metric grounding.
 */

export type ChatStemSet = ReadonlySet<string>;

export type ChatParsedPart = {
  readonly clause: string;
  readonly sep: string;
  readonly inParen: boolean;
  readonly parenHasMetric: boolean;
  readonly occs: ReadonlyArray<ChatOccurrence>;
  readonly stems: ChatStemSet;
};

export type GroupedChatOccurrence = ChatOccurrence & {
  readonly groupId: number;
  readonly extraTail?: ChatStemSet;
};

export type MutableGroupedChatOccurrence = Omit<
  GroupedChatOccurrence,
  'tailStems' | 'extraTail'
> & {
  readonly tailStems: Set<string>;
  extraTail?: ChatStemSet;
  tailNode?: ChatTailNode;
};

export type ChatScopeState = {
  carry: Set<string>;
  carrySealed: boolean;
  carryIsPrep: boolean;
  carryHasVerb: boolean;
  yearCarry: Set<string>;
  activeScope: Set<string>;
  scopePending: boolean;
  scopeOnce: boolean;
  sentenceSubjects: ChatStemSet;
  prevHadOccs: boolean;
  prevClauseStart: number;
  curGroupId: number;
  frontedGroupId: number;
  frontedSepSeen: boolean;
  chainClauseStart: number;
  chainUntil: [number, number];
  chainVal: [boolean, boolean];
  chainSawMetric: [boolean, boolean];
  readonly span: ChatClauseSpanCache;
};

export const chatFrontedPrepClauseRe =
  /^\s*(?:in|for|at|during|across|within|on|from|under|over)\b/iu;
const chatContPrepLeadRe =
  /^\s*(?:in|for|at|during|across|within|on|from|under|over|with|via|using|through|throughout|spanning|covering|supporting|including|totaling|totalling|among|between|per|by)\b/iu;
export const chatActionVerbRe =
  /\b(?:cut(?:s|ting)?|reduc(?:e|ed|es|ing)|lower(?:ed|s|ing)?|drop(?:ped|s|ping)?|decreas(?:e|ed|es|ing)|increas(?:e|ed|es|ing)|rais(?:e|ed|es|ing)|achiev(?:e|ed|es|ing)|sav(?:e|ed|es|ing)|improv(?:e|ed|es|ing)|built|build(?:s|ing)?|ship(?:ped|s|ping)?)\b/iu;
export const chatFiniteVerbRe =
  /\b(?:is|are|was|were|be|been|being|am|has|have|had|do|does|did|will|would|can|could|may|might|shall|should|must|became|becomes|remain(?:s|ed)?|seem(?:s|ed)?|appear(?:s|ed)?|grew|rose|fell|dropped|jumped|climbed|stayed|kept|hit|reached|exceeded|surpassed)\b/iu;

export const unionChatStems = (a: ChatStemSet, b: ChatStemSet): ChatStemSet => {
  if (b.size === 0) {
    return a;
  }
  return a.size === 0 ? b : new Set([...a, ...b]);
};

export function chatQualKindOf(tok: string): '' | 'period' | 'region' {
  if (!StudioMetricLex.isShortOrPeriodQualifier(tok)) {
    return '';
  }
  return StudioMetricLex.isQualifierStem(tok) || /\d/u.test(tok) ? 'period' : 'region';
}

export function chatScopeForNonQualPart(
  activeScope: Set<string>,
  partStems: ChatStemSet,
): Set<string> {
  if (activeScope.size === 0) {
    return activeScope;
  }
  for (const kind of ['period', 'region'] as const) {
    const scopeHasKind = [...activeScope].some((s) => chatQualKindOf(s) === kind);
    const partHasNew = [...partStems].some(
      (s) => chatQualKindOf(s) === kind && !activeScope.has(s),
    );
    if (scopeHasKind && partHasNew) {
      return new Set();
    }
  }
  return activeScope;
}

const chatContNumLeadRe =
  /^\s*(?:(?:all|both|every|each|total|about|around|approx(?:imately)?|nearly|almost|roughly|over|under|up\s+to|at\s+least|at\s+most|more\s+than|less\s+than)\s+)?\d/iu;

export const chatUnitTagsOf = (occ: ChatOccurrence): ReadonlyArray<string> =>
  [...occ.aliasPairs, ...occ.nounPairs].map((pair) => pair.split('|')[1] ?? '').filter(Boolean);

function hasChatQualOrUnitConflict(
  part: ChatParsedPart,
  span: ChatClauseSpanCache,
  checkUnits: boolean,
): boolean {
  if (
    checkUnits &&
    part.occs.some(
      (occ) => occ.qualifier === undefined && chatUnitTagsOf(occ).some((u) => span.units.has(u)),
    )
  ) {
    return true;
  }
  return (
    span.quals.size > 0 &&
    (['period', 'region'] as const).some(
      (kind) =>
        [...span.quals].some((s) => chatQualKindOf(s) === kind) &&
        [...part.stems].some((s) => chatQualKindOf(s) === kind && !span.quals.has(s)),
    )
  );
}

export const chatFrontedBridgeSepRe =
  /^(?:and|or|nor|&|\+|\/|along\s+with|as\s+well\s+as|together\s+with|in\s+addition\s+to|coupled\s+with|combined\s+with|plus|alongside|besides|also|then|still|even|furthermore|moreover|additionally|meanwhile|simultaneously|concurrently)$/iu;
const chatRangeToRelRe = /\b(?:down\s+to|up\s+to|to)\b/iu;
const chatRangeFromRelRe = /\bfrom\b/iu;
const chatRangeWordExpr =
  '\\b(?:cut(?:ting)?|drop(?:ped|ping)?|reduction|reduc(?:ed|ing)|decrease|decreas(?:ed|ing)|decline|fall(?:ing)?|dip|improvement|improv(?:ed|ing)|change|chang(?:ed|ing)|move|mov(?:ed|ing)|shift(?:ed|ing)?|swing|jump(?:ing)?|gain|boost(?:ed|ing)?|rise|rising|increase|increas(?:ed|ing)|spike|delta|savings?|lower(?:ed|ing)|slash(?:ed|ing)|trim(?:med|ming)|par(?:ed|ing)|halv(?:ed|ing)|shrunk|shrinking|narrow(?:ed|ing)|compress(?:ed|ing)|brought|bring(?:ing)?|optimiz(?:ed|ing)|accelerat(?:ed|ing)|rais(?:ed|ing)|grown|growing|expand(?:ed|ing)|doubl(?:ed|ing)|tripl(?:ed|ing)|lift(?:ed|ing)|push(?:ed|ing)|pull(?:ed|ing)|driven|driv(?:ing)?|taken|taking|coming|going|climbing|starting|ending|reaching|hitting|down|up|back)\\b';
const chatRangeWordRe = new RegExp(chatRangeWordExpr, 'iu');
const chatRangeWordGlobalRe = new RegExp(chatRangeWordExpr, 'giu');
const chatRangeAdvGlobalRe =
  /\b(?!(?:early|daily|weekly|monthly|yearly|quarterly)\b)[a-z'’-]+ly\b/giu;
export const chatCoordScopeSepRe =
  /^(?:and|or|&|\+|\/|along\s+with|as\s+well\s+as|together\s+with|in\s+addition\s+to|coupled\s+with|combined\s+with|plus|alongside|also|additionally|furthermore|moreover|besides)$/iu;
const chatScopePrepBeforeNumRe =
  /\b(?:across|in|at|on|for|over|under|with|within|through|throughout|via|using|per|among|between|during)\s*$/iu;
const chatPrefixBeforeNum = (clause: string): string =>
  clause.split(/\d{1,12}(?:[.,]\d{1,12}){0,4}/u, 1)[0] ?? '';

function matchesChatRangeLead(
  clause: string,
  prevSubjs: ReadonlySet<string>,
  relRe: RegExp,
): boolean {
  const beforeNum = chatPrefixBeforeNum(clause);
  const hit = relRe.exec(beforeNum);
  if (!hit) {
    return false;
  }
  const prefix = beforeNum.slice(0, hit.index).trim();
  if (prefix === '') {
    return true;
  }
  const words = prefix.split(/\s+/u);
  if (words.length > 8 || !chatRangeWordRe.test(prefix)) {
    return false;
  }
  const stripped = prefix
    .replaceAll(chatRangeWordGlobalRe, ' ')
    .replaceAll(chatRangeAdvGlobalRe, ' ');
  const stems = StudioMetricLex.subjectStemsOf(stripped);
  return [...stems].every((s) => prevSubjs.has(s));
}

function isChatRangeContinuation(part: ChatParsedPart, span: ChatClauseSpanCache): boolean {
  const curHasFrom = part.occs.some((o) => o.qualifier === undefined && o.rel === 'from');
  const curHasTo = part.occs.some((o) => o.qualifier === undefined && o.rel === 'to');
  return (
    (span.hasFrom &&
      !span.hasTo &&
      !curHasFrom &&
      matchesChatRangeLead(part.clause, span.subjs, chatRangeToRelRe)) ||
    (!span.hasFrom &&
      !curHasTo &&
      span.allowsFrom &&
      matchesChatRangeLead(part.clause, span.subjs, chatRangeFromRelRe))
  );
}

export function isChatMetricContinuation(
  part: ChatParsedPart,
  state: ChatScopeState,
  out: ReadonlyArray<MutableGroupedChatOccurrence>,
  prevHadOccs: boolean,
  forceCheckUnits = false,
): boolean {
  if (
    !prevHadOccs ||
    state.prevClauseStart < 0 ||
    (!StudioMetricVerbs.chatContSepRe.test(part.sep) && !chatCoordScopeSepRe.test(part.sep)) ||
    chatFiniteVerbRe.test(part.clause)
  ) {
    return false;
  }
  StudioMetricVerbs.syncChatClauseSpan(
    state.span,
    out,
    Math.max(0, state.prevClauseStart),
    chatQualKindOf,
    chatUnitTagsOf,
  );
  const rangeCont = isChatRangeContinuation(part, state.span);
  if (!rangeCont && chatActionVerbRe.test(part.clause)) {
    return false;
  }
  const hasLead =
    rangeCont ||
    chatContPrepLeadRe.test(part.clause) ||
    chatContNumLeadRe.test(part.clause) ||
    (state.span.hasTail && chatScopePrepBeforeNumRe.test(chatPrefixBeforeNum(part.clause))) ||
    /[([]/u.test(part.sep);
  return hasLead && !hasChatQualOrUnitConflict(part, state.span, forceCheckUnits || !rangeCont);
}

function chatCommaChainFeedsNextMetric(
  parsed: ReadonlyArray<ChatParsedPart>,
  idx: number,
  out: ReadonlyArray<MutableGroupedChatOccurrence>,
  state: ChatScopeState,
): boolean {
  const slot = StudioMetricVerbs.isChatSubjectNpLead(parsed[idx]?.clause ?? '') ? 1 : 0;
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
    if (!StudioMetricVerbs.isChatFrontedSepLink(next.sep, chatFrontedBridgeSepRe, slot === 1)) {
      break;
    }
    const prevStart = state.prevClauseStart;
    const hasActionOrFinite =
      chatActionVerbRe.test(next.clause) || chatFiniteVerbRe.test(next.clause);
    if (hasActionOrFinite) {
      result = true;
      break;
    }
    if (next.occs.some((o) => o.qualifier === undefined)) {
      sawMetric = true;
      if (!isChatMetricContinuation(next, state, out, prevStart >= 0, true)) {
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

const isChatInlineParenSep = (part: ChatParsedPart): boolean =>
  (part.inParen && !StudioMetricVerbs.chatParenBreakSepRe.test(part.sep)) ||
  /^[([]+$/u.test(part.sep);

function chatTrailingModifierStems(
  part: ChatParsedPart,
  feedsNextMetric: boolean,
  qualOnly: boolean,
  prevHasTail: boolean,
): ChatStemSet {
  if ((part.occs.length > 0 && !qualOnly) || chatActionVerbRe.test(part.clause)) {
    return new Set();
  }
  const noFinite = !chatFiniteVerbRe.test(part.clause);
  const hasContLead = chatContPrepLeadRe.test(part.clause);
  const smallBareTail = part.stems.size > 0 && part.stems.size <= 4 && noFinite;
  const inlineParen = noFinite && isChatInlineParenSep(part);
  const nonFeedTail =
    !feedsNextMetric &&
    (/[([]/u.test(part.sep) ||
      (StudioMetricVerbs.chatTrailSepRe.test(part.sep) &&
        (hasContLead || qualOnly || smallBareTail)) ||
      (chatCoordScopeSepRe.test(part.sep) && (prevHasTail || hasContLead) && smallBareTail));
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

const resetChatMetricChains = (state: ChatScopeState): void => {
  for (const s of [0, 1] as const) {
    if (state.chainSawMetric[s]) {
      state.chainUntil[s] = -1;
    }
  }
};

export function applyChatTrailingTail(
  parsed: ReadonlyArray<ChatParsedPart>,
  idx: number,
  state: ChatScopeState,
  out: ReadonlyArray<MutableGroupedChatOccurrence>,
): { readonly qualOnly: boolean; readonly absorbed: boolean } {
  const part = parsed[idx];
  const qualOnly =
    part !== undefined && part.occs.length > 0 && part.occs.every((o) => o.qualifier !== undefined);
  if (!part || !state.prevHadOccs || out.length === 0) {
    return { qualOnly, absorbed: false };
  }
  const start = Math.max(0, state.prevClauseStart >= 0 ? state.prevClauseStart : out.length - 1);
  StudioMetricVerbs.syncChatClauseSpan(state.span, out, start, chatQualKindOf, chatUnitTagsOf);
  const prevHasTail = state.span.hasTail;
  const extra = chatTrailingModifierStems(
    part,
    chatCommaChainFeedsNextMetric(parsed, idx, out, state),
    qualOnly,
    prevHasTail,
  );
  if (extra.size === 0) {
    return { qualOnly, absorbed: false };
  }
  const { attached, qualsChanged } = StudioMetricVerbs.appendChatSpanTail(
    state.span,
    out,
    start,
    out.length,
    extra,
    chatQualKindOf,
  );
  if (!prevHasTail || qualsChanged) {
    resetChatMetricChains(state);
  }
  if (attached && state.scopePending) {
    addTailStemSet(state.activeScope, extra);
  }
  return { qualOnly, absorbed: attached };
}

export function propagateChatContinuationTail(
  state: ChatScopeState,
  out: ReadonlyArray<MutableGroupedChatOccurrence>,
  prevClauseStart: number,
  clauseStart: number,
  prefixStems: ChatStemSet = new Set(),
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
  StudioMetricVerbs.syncChatClauseSpan(state.span, out, start, chatQualKindOf, chatUnitTagsOf);
  const { qualsChanged } = StudioMetricVerbs.appendChatSpanTail(
    state.span,
    out,
    start,
    clauseStart,
    tail,
    chatQualKindOf,
  );
  if (qualsChanged) {
    resetChatMetricChains(state);
  }
}
