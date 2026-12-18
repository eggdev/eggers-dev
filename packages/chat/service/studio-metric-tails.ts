import { isQualifierStem, isShortOrPeriodQualifier } from '@repo/chat/service/studio-metric-lex';
import type { ChatOccurrence } from '@repo/chat/service/studio-metric-lex';

/**
 * Trailing qualifier attachment and sentence-fronted scope carryover helpers
 * for Studio chat metric grounding.
 */

export type ChatStemSet = ReadonlySet<string>;

export type ChatParsedPart = {
  readonly clause: string;
  readonly sep: string;
  readonly occs: ReadonlyArray<ChatOccurrence>;
  readonly stems: ChatStemSet;
};

export type GroupedChatOccurrence = ChatOccurrence & {
  readonly groupId: number;
};

export type ChatScopeState = {
  carry: ChatStemSet;
  carryIsPrep: boolean;
  yearCarry: ChatStemSet;
  activeScope: ChatStemSet;
  scopePending: boolean;
  sentenceSubjects: ChatStemSet;
  prevHadOccs: boolean;
  prevClauseStart: number;
  curGroupId: number;
};

const chatFrontedPrepClauseRe = /^\s*(?:in|for|at|during|across|within|on|from|under|over)\b/iu;
const chatContPrepLeadRe =
  /^\s*(?:in|for|at|during|across|within|on|from|under|over|with|via|using|through|throughout|spanning|covering|supporting|including|totaling|totalling|among|between|per|by)\b/iu;
const chatActionVerbRe =
  /\b(?:cut(?:s|ting)?|reduc(?:e|ed|es|ing)|lower(?:ed|s|ing)?|drop(?:ped|s|ping)?|decreas(?:e|ed|es|ing)|increas(?:e|ed|es|ing)|rais(?:e|ed|es|ing)|achiev(?:e|ed|es|ing)|sav(?:e|ed|es|ing)|improv(?:e|ed|es|ing)|built|build(?:s|ing)?|ship(?:ped|s|ping)?)\b/iu;
const chatFiniteVerbRe =
  /\b(?:is|are|was|were|be|been|being|am|has|have|had|do|does|did|will|would|can|could|may|might|shall|should|must|became|becomes|remain(?:s|ed)?|seem(?:s|ed)?|appear(?:s|ed)?|grew|rose|fell|dropped|jumped|climbed|stayed|kept|hit|reached|exceeded|surpassed)\b/iu;

export function unionChatStems(a: ChatStemSet, b: ChatStemSet): ChatStemSet {
  if (b.size === 0) {
    return a;
  }
  return a.size === 0 ? b : new Set([...a, ...b]);
}

export function chatQualKindOf(tok: string): '' | 'period' | 'region' {
  if (!isShortOrPeriodQualifier(tok)) {
    return '';
  }
  return isQualifierStem(tok) || /\d/u.test(tok) ? 'period' : 'region';
}

export function chatScopeForNonQualPart(
  activeScope: ChatStemSet,
  partStems: ChatStemSet,
): ChatStemSet {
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

const isChatFrontedScopeClause = (
  part: ChatParsedPart,
  idx: number,
  nextNonEmpty: ChatParsedPart | undefined,
): boolean =>
  part.occs.length === 0 &&
  part.stems.size > 0 &&
  !chatActionVerbRe.test(part.clause) &&
  !chatFiniteVerbRe.test(part.clause) &&
  (chatFrontedPrepClauseRe.test(part.clause) || (idx === 0 && part.stems.size <= 3)) &&
  nextNonEmpty !== undefined &&
  /^[,:]$/u.test(nextNonEmpty.sep);

const chatTrailSepRe = /^[)\]]*(?:[,–—:/|]|-{1,2})$|^[)\]]+$/u;
const chatContNumLeadRe =
  /^\s*(?:(?:all|both|every|each|total|about|around|approx(?:imately)?|nearly|almost|roughly|over|under|up\s+to|at\s+least|at\s+most|more\s+than|less\s+than)\s+)?\d/iu;

export const chatUnitTagsOf = (occ: ChatOccurrence): ReadonlyArray<string> =>
  [...occ.aliasPairs, ...occ.nounPairs].map((pair) => pair.split('|')[1] ?? '').filter(Boolean);

function hasChatQualOrUnitConflict(
  part: ChatParsedPart,
  out: ReadonlyArray<ChatOccurrence>,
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
      if (chatQualKindOf(s) !== '') {
        prevQuals.add(s);
      }
    }
    if (checkUnits) {
      for (const u of chatUnitTagsOf(occ)) {
        prevUnits.add(u);
      }
    }
  }
  if (
    checkUnits &&
    part.occs.some(
      (occ) => occ.qualifier === undefined && chatUnitTagsOf(occ).some((u) => prevUnits.has(u)),
    )
  ) {
    return true;
  }
  return (
    prevQuals.size > 0 &&
    (['period', 'region'] as const).some(
      (kind) =>
        [...prevQuals].some((s) => chatQualKindOf(s) === kind) &&
        [...part.stems].some((s) => chatQualKindOf(s) === kind && !prevQuals.has(s)),
    )
  );
}

const chatRangeToLeadRe = /^\s*(?:down\s+to|up\s+to|to)\b/iu;
const chatRangeFromLeadRe = /^\s*from\b/iu;
const chatCoordScopeSepRe =
  /^(?:and|or|&|\+|along\s+with|as\s+well\s+as|together\s+with|plus|alongside)$/iu;
const chatScopePrepBeforeNumRe =
  /\b(?:across|in|at|on|for|over|under|with|within|through|throughout|via|using|per|among|between|during)\s*$/iu;
const chatPrefixBeforeNum = (clause: string): string =>
  clause.split(/\d{1,12}(?:[.,]\d{1,12}){0,4}/u, 1)[0] ?? '';

function isChatRangeContinuation(
  part: ChatParsedPart,
  out: ReadonlyArray<ChatOccurrence>,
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
    (chatRangeToLeadRe.test(part.clause) && prevHasFrom && !prevHasTo && !curHasFrom) ||
    (chatRangeFromLeadRe.test(part.clause) &&
      !prevHasFrom &&
      !curHasTo &&
      prevOccs.some((o) => o.rel === 'to' || o.rel === 'at' || o.rel === ''))
  );
}

export function isChatMetricContinuation(
  part: ChatParsedPart,
  prevHadOccs: boolean,
  out: ReadonlyArray<ChatOccurrence>,
  prevClauseStart: number,
  forceCheckUnits = false,
): boolean {
  if (
    !prevHadOccs ||
    prevClauseStart < 0 ||
    (!/^[,()[\]–—:/|-]+$/u.test(part.sep) && !chatCoordScopeSepRe.test(part.sep)) ||
    chatActionVerbRe.test(part.clause) ||
    chatFiniteVerbRe.test(part.clause)
  ) {
    return false;
  }
  const parenSep = /[([]/u.test(part.sep);
  const rangeCont = isChatRangeContinuation(part, out, prevClauseStart);
  const prevHasTail = out
    .slice(Math.max(0, prevClauseStart))
    .some((occ) => occ.qualifier === undefined && occ.tailStems.size > 0);
  const scopePrepLead =
    prevHasTail && chatScopePrepBeforeNumRe.test(chatPrefixBeforeNum(part.clause));
  const hasLead =
    parenSep ||
    rangeCont ||
    chatContPrepLeadRe.test(part.clause) ||
    chatContNumLeadRe.test(part.clause) ||
    scopePrepLead;
  return (
    hasLead && !hasChatQualOrUnitConflict(part, out, prevClauseStart, forceCheckUnits || !rangeCont)
  );
}

function chatCommaChainFeedsNextMetric(
  parsed: ReadonlyArray<ChatParsedPart>,
  idx: number,
  out: ReadonlyArray<ChatOccurrence>,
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
      chatActionVerbRe.test(next.clause) || chatFiniteVerbRe.test(next.clause);
    if (
      hasActionOrFinite ||
      (next.occs.some((o) => o.qualifier === undefined) &&
        !isChatMetricContinuation(next, prevClauseStart >= 0, out, prevClauseStart, true))
    ) {
      return true;
    }
  }
  return false;
}

function chatTrailingModifierStems(
  part: ChatParsedPart,
  feedsNextMetric: boolean,
  qualOnly: boolean,
  prevHasTail: boolean,
): ChatStemSet {
  if ((part.occs.length > 0 && !qualOnly) || chatActionVerbRe.test(part.clause)) {
    return new Set();
  }
  const parenSep = /[([]/u.test(part.sep) && !feedsNextMetric;
  const smallBareTail =
    part.stems.size > 0 && part.stems.size <= 4 && !chatFiniteVerbRe.test(part.clause);
  const commaOrDashSep =
    chatTrailSepRe.test(part.sep) &&
    (chatContPrepLeadRe.test(part.clause) || qualOnly || smallBareTail) &&
    !feedsNextMetric;
  const coordTailSep =
    chatCoordScopeSepRe.test(part.sep) &&
    (prevHasTail || chatContPrepLeadRe.test(part.clause)) &&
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

export function applyChatTrailingTail(
  parsed: ReadonlyArray<ChatParsedPart>,
  idx: number,
  prevHadOccs: boolean,
  prevClauseStart: number,
  out: Array<ChatOccurrence>,
): { readonly qualOnly: boolean; readonly absorbed: boolean } {
  const part = parsed[idx];
  const qualOnly =
    part !== undefined && part.occs.length > 0 && part.occs.every((o) => o.qualifier !== undefined);
  if (!part || !prevHadOccs || out.length === 0) {
    return { qualOnly, absorbed: false };
  }
  const start = Math.max(0, prevClauseStart >= 0 ? prevClauseStart : out.length - 1);
  const prevHasTail = out
    .slice(start)
    .some((occ) => occ.qualifier === undefined && occ.tailStems.size > 0);
  const extra = chatTrailingModifierStems(
    part,
    chatCommaChainFeedsNextMetric(parsed, idx, out, prevClauseStart),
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
      out[k] = { ...occ, tailStems: unionChatStems(occ.tailStems, extra) };
      attached = true;
    }
  }
  return { qualOnly, absorbed: attached };
}

export function assignChatGroupId(
  state: ChatScopeState,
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

export function propagateChatContinuationTail(
  out: Array<ChatOccurrence>,
  prevClauseStart: number,
  clauseStart: number,
  prefixStems: ChatStemSet = new Set(),
): void {
  let tail: ChatStemSet = prefixStems;
  for (let k = clauseStart; k < out.length; k += 1) {
    const occ = out[k];
    if (occ && occ.qualifier === undefined) {
      tail = unionChatStems(tail, occ.tailStems);
    }
  }
  if (tail.size === 0) {
    return;
  }
  for (let k = Math.max(0, prevClauseStart); k < clauseStart; k += 1) {
    const occ = out[k];
    if (occ && occ.qualifier === undefined) {
      out[k] = { ...occ, tailStems: unionChatStems(occ.tailStems, tail) };
    }
  }
}

export function applyChatEmptyScopePart(
  state: ChatScopeState,
  part: ChatParsedPart,
  idx: number,
  nextNonEmpty: ChatParsedPart | undefined,
  absorbed: boolean,
): void {
  if (
    !absorbed &&
    state.prevHadOccs &&
    part.stems.size === 0 &&
    part.clause.trim() === '' &&
    chatTrailSepRe.test(part.sep)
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
    chatFrontedPrepClauseRe.test(part.clause) && !chatActionVerbRe.test(part.clause);
  state.sentenceSubjects = part.stems.size > 0 ? state.carry : state.sentenceSubjects;
  if (isChatFrontedScopeClause(part, idx, nextNonEmpty)) {
    state.activeScope =
      state.scopePending && /^[,:]$/u.test(part.sep)
        ? unionChatStems(state.activeScope, part.stems)
        : part.stems;
    state.scopePending = true;
  } else if (part.stems.size > 0) {
    state.activeScope = new Set();
    state.scopePending = false;
  }
}
