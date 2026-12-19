import { subjectStemsOf } from '@repo/chat/service/studio-metric-lex';
import { isAllGenericChatAgentStems } from '@repo/chat/service/studio-metric-rel';
import {
  chatActionVerbRe,
  chatCoordScopeSepRe,
  chatFiniteVerbRe,
  chatFrontedBridgeSepRe,
  chatFrontedPrepClauseRe,
  chatScopeForNonQualPart,
  chatUnitTagsOf,
} from '@repo/chat/service/studio-metric-tails';
import type {
  ChatParsedPart,
  ChatScopeState,
  ChatStemSet,
} from '@repo/chat/service/studio-metric-tails';
import {
  chatEmptyDelimSepRe,
  chatFrontedOpenSepRe,
  chatFrontedSepRe,
  chatParenBreakSepRe,
  createChatSpanCache,
  hasChatClauseActionVerb,
  hasCompletedChatClauseVerb,
  isBareChatFrontedScope,
  isChatFrontedFollow,
  isChatFrontedSepLink,
  resetChatSpanCache,
} from '@repo/chat/service/studio-metric-verbs';

/** Creates an empty chat sentence scope state with a fresh `ChatClauseSpanCache`. */
export const createChatScopeState = (): ChatScopeState => ({
  carry: new Set(),
  carrySealed: false,
  carryIsPrep: false,
  carryHasVerb: false,
  yearCarry: new Set(),
  activeScope: new Set(),
  scopePending: false,
  scopeOnce: false,
  sentenceSubjects: new Set(),
  prevHadOccs: false,
  prevClauseStart: -1,
  curGroupId: -1,
  frontedGroupId: -1,
  frontedSepSeen: false,
  chainClauseStart: -1,
  chainUntil: [-1, -1],
  chainVal: [false, false],
  chainSawMetric: [false, false],
  span: createChatSpanCache(),
});

/**
 * Source-group conflict detection and claim-group compatibility checking
 * so separate employer or period scopes cannot be stitched into one chat claim.
 */

const chatContrastSepRe =
  /^(?:compared\s+(?:with|to)|in\s+contrast\s+(?:with|to)|as\s+opposed\s+to|relative\s+to|versus|vs|whereas|instead\s+of|rather\s+than|[.!?]+)$/iu;

const isChatInlineModifierPart = (part: ChatParsedPart): boolean =>
  (part.inParen && !part.parenHasMetric) ||
  (((part.inParen && !chatParenBreakSepRe.test(part.sep)) || /^[([]/u.test(part.sep)) &&
    !chatActionVerbRe.test(part.clause) &&
    !chatFiniteVerbRe.test(part.clause));

const chatActionGlobalRe = new RegExp(chatActionVerbRe.source, 'giu');

const isChatFrontedScopeClause = (
  part: ChatParsedPart,
  idx: number,
  nextFronted: boolean,
  state: ChatScopeState,
  nextSep: string,
  hasVerb: boolean,
): boolean =>
  part.occs.length === 0 &&
  part.stems.size > 0 &&
  !hasVerb &&
  (chatFrontedPrepClauseRe.test(part.clause) ||
    isBareChatFrontedScope(
      part.clause,
      part.stems.size,
      idx,
      state.scopePending,
      state.frontedSepSeen,
      nextSep,
      part.inParen,
      part.parenHasMetric,
      isAllGenericChatAgentStems(part.stems),
    )) &&
  nextFronted;

const addChatStems = (target: Set<string>, src: ChatStemSet): void => {
  for (const s of src) {
    target.add(s);
  }
};

const isSkippedEmptyChatDelim = (
  state: ChatScopeState,
  part: ChatParsedPart,
  absorbed: boolean,
  nextSep: string,
) =>
  !absorbed &&
  state.prevHadOccs &&
  part.stems.size === 0 &&
  part.clause.trim() === '' &&
  (chatEmptyDelimSepRe.test(part.sep) ||
    chatCoordScopeSepRe.test(part.sep) ||
    (part.inParen && !chatParenBreakSepRe.test(part.sep)) ||
    (/^[;.!?]+$/u.test(part.sep) && /^[;.!?)\]]+$/u.test(nextSep)));

const canKeepChatFrontedGroup = (
  state: ChatScopeState,
  part: ChatParsedPart,
  isFronted: boolean,
  nextSep: string,
): boolean =>
  !isFronted &&
  (state.frontedGroupId >= 0 || state.scopePending) &&
  (part.stems.size === 0 || isChatFrontedSepLink(nextSep, chatFrontedBridgeSepRe, true)) &&
  (state.activeScope.size === 0 ||
    chatScopeForNonQualPart(state.activeScope, part.stems).size > 0) &&
  !hasChatClauseActionVerb(part.clause, chatActionGlobalRe) &&
  !hasCompletedChatClauseVerb(part.clause, chatFiniteVerbRe) &&
  isChatFrontedSepLink(part.sep, chatFrontedBridgeSepRe, state.frontedSepSeen);

const isPreservedChatParenAside = (state: ChatScopeState, part: ChatParsedPart, hasVerb: boolean) =>
  part.inParen &&
  !part.parenHasMetric &&
  (state.prevHadOccs || state.frontedGroupId >= 0 || state.scopePending) &&
  (chatParenBreakSepRe.test(part.sep) ||
    hasVerb ||
    !chatFrontedPrepClauseRe.test(part.clause) ||
    (state.scopePending && isAllGenericChatAgentStems(part.stems)));

const chatClauseBreakSepRe =
  /^(?:;|but|however|though|although|while|whilst|whereas|yet|and|or|nor|because|since|when|whenever|after|before|until|once|so|compared\s+(?:with|to)|in\s+contrast\s+(?:with|to)|as\s+opposed\s+to|relative\s+to|versus|vs|instead\s+of|rather\s+than)$/iu;
const chatTrailingScopePrepRe = /\b(?:at|in|for|across|during|within|on|from)\s+([^()[\]]+)$/iu;

const isChatPpLink = (sep: string, nf: boolean) =>
  chatFrontedBridgeSepRe.test(sep) || (/^[([]+$/u.test(sep) && nf);

const tryChatTrailingScopePp = (
  state: ChatScopeState,
  part: ChatParsedPart,
  hasVerb: boolean,
  allowPp: boolean,
): boolean => {
  if (!allowPp || state.carryHasVerb || hasVerb || part.inParen || part.stems.size === 0) {
    return false;
  }
  const tail = chatTrailingScopePrepRe.exec(part.clause)?.[1];
  const ppStems = tail ? subjectStemsOf(tail) : undefined;
  if (!ppStems || ppStems.size === 0) {
    return false;
  }
  state.activeScope = new Set(ppStems);
  state.scopePending = true;
  state.scopeOnce = true;
  state.frontedSepSeen = true;
  return true;
};

const applyChatEmptyCarry = (
  state: ChatScopeState,
  part: ChatParsedPart,
  isFronted: boolean,
  chained: boolean,
  keep: boolean,
  hasVerb: boolean,
  idx: number,
  allowPp: boolean,
): void => {
  if (part.stems.size > 0) {
    state.carry = state.carrySealed ? new Set(state.carry) : state.carry;
    state.carrySealed = false;
    addChatStems(state.carry, part.stems);
    state.sentenceSubjects = state.carry;
  }
  state.carryIsPrep ||= chatFrontedPrepClauseRe.test(part.clause) && !hasVerb;
  if (isFronted) {
    state.activeScope = chained ? state.activeScope : new Set();
    addChatStems(state.activeScope, part.stems);
    state.scopePending = true;
    state.scopeOnce = chained ? state.scopeOnce : idx > 0 && part.inParen;
  } else if (
    !keep &&
    !tryChatTrailingScopePp(state, part, hasVerb, allowPp) &&
    part.stems.size > 0
  ) {
    Object.assign(state, { activeScope: new Set(), scopePending: false, scopeOnce: false });
  }
  if (!part.inParen) {
    state.carryHasVerb ||= hasVerb;
  }
};

/** Updates chat sentence scope state for clauses with no numeric occurrences. */
export function applyChatEmptyScopePart(
  state: ChatScopeState,
  part: ChatParsedPart,
  idx: number,
  nextFronted: boolean,
  absorbed: boolean,
  nextSep = '',
): void {
  if (isSkippedEmptyChatDelim(state, part, absorbed, nextSep)) {
    if (state.frontedGroupId >= 0 && chatFrontedSepRe.test(part.sep)) {
      state.frontedSepSeen = true;
    }
    return;
  }
  if (!part.inParen && chatClauseBreakSepRe.test(part.sep)) {
    state.carryHasVerb = false;
  }
  const hasVerb =
    hasChatClauseActionVerb(part.clause, chatActionGlobalRe) ||
    hasCompletedChatClauseVerb(part.clause, chatFiniteVerbRe);
  if (!absorbed && isPreservedChatParenAside(state, part, hasVerb)) {
    return;
  }
  state.prevHadOccs = absorbed;
  if (absorbed) {
    return;
  }
  const isFronted =
    !(state.carryHasVerb && part.inParen) &&
    isChatFrontedScopeClause(part, idx, nextFronted, state, nextSep, hasVerb);
  const chainedFronted =
    isFronted && state.scopePending && (chatFrontedSepRe.test(part.sep) || part.inParen);
  const keepFronted = canKeepChatFrontedGroup(state, part, isFronted, nextSep);
  state.prevClauseStart = -1;
  resetChatSpanCache(state.span);
  state.curGroupId = -1;
  state.frontedGroupId = chainedFronted || keepFronted ? state.frontedGroupId : -1;
  state.frontedSepSeen =
    keepFronted && (state.frontedSepSeen || chatFrontedOpenSepRe.test(part.sep));
  state.chainUntil = [-1, -1];
  const ppOk = isChatPpLink(nextSep, nextFronted);
  applyChatEmptyCarry(state, part, isFronted, chainedFronted, keepFronted, hasVerb, idx, ppOk);
}

const advanceChatEmptyFollow = (
  part: ChatParsedPart,
  follow: { sawDelim: boolean; closedParen: boolean },
): void => {
  if (chatFrontedSepRe.test(part.sep) || (follow.closedParen && /^[([]+$/u.test(part.sep))) {
    follow.sawDelim = true;
    follow.closedParen = false;
  } else if (/^[)\]]+$/u.test(part.sep)) {
    follow.closedParen = true;
  } else if (!(part.inParen && !part.parenHasMetric)) {
    if (chatContrastSepRe.test(part.sep)) {
      follow.sawDelim = false;
      follow.closedParen = false;
    } else if (!/^[;.!?\s]+$/u.test(part.sep) && !part.inParen) {
      follow.closedParen = false;
    }
  }
};

/** Precomputes whether a chat clause is followed by a fronted-scope delimiter in `O(N)`. */
export function computeChatFrontedFollow(
  parsed: ReadonlyArray<ChatParsedPart>,
): ReadonlyArray<boolean> {
  const out = Array.from<boolean>({ length: parsed.length }).fill(false);
  let nextNonEmpty: ChatParsedPart | undefined;
  let nextIdx = -1;
  const follow = { sawDelim: false, closedParen: false };
  for (let i = parsed.length - 1; i >= 0; i -= 1) {
    const part = parsed[i];
    if (nextNonEmpty !== undefined) {
      const inlineNext = isChatInlineModifierPart(nextNonEmpty) && (out[nextIdx] ?? false);
      out[i] = isChatFrontedFollow(
        part,
        nextNonEmpty.sep,
        follow.sawDelim,
        inlineNext,
        follow.closedParen,
      );
    }
    if (!part) {
      continue;
    }
    if (part.occs.length > 0 || part.stems.size > 0 || part.clause.trim() !== '') {
      nextNonEmpty = part;
      nextIdx = i;
      follow.sawDelim = false;
      follow.closedParen = /^[)\]]+$/u.test(part.sep);
    } else {
      advanceChatEmptyFollow(part, follow);
    }
  }
  return out;
}

/** Whether a metric-bearing clause (e.g. `At Beta Cloud across 6 regions, ...`) fronts sentence scope. */
const isFrontedChatOccScope = (
  part: ChatParsedPart,
  idx: number,
  nextFronted: boolean,
  state: ChatScopeState,
): boolean =>
  part.occs.some((o) => o.qualifier === undefined) &&
  !chatActionVerbRe.test(part.clause) &&
  !chatFiniteVerbRe.test(part.clause) &&
  (chatFrontedPrepClauseRe.test(part.clause) ||
    (idx === 0 && part.stems.size <= 3) ||
    state.carryIsPrep) &&
  nextFronted;

/** Extracts scope stems from a fronted chat metric clause without leaking its unit-noun stems. */
function frontedChatOccScopeStems(part: ChatParsedPart, carry: ChatStemSet): Set<string> {
  const unitStems = new Set(
    part.occs.flatMap((occ) => [
      ...occ.nounPairs.map((p) => p.split('|')[1] ?? '').filter(Boolean),
      ...chatUnitTagsOf(occ),
    ]),
  );
  const out = new Set<string>(carry);
  for (const s of part.stems) {
    if (!unitStems.has(s)) {
      out.add(s);
    }
  }
  return out;
}

/** Assigns a claim/source group id while keeping fronted scope clauses linked to the following metric. */
export function assignChatGroupId(
  state: ChatScopeState,
  partSep: string,
  absorbed: boolean,
  qualOnly: boolean,
  cont: boolean,
  frontedOcc: boolean,
  groupSeq: { next: number },
): number {
  const canInheritFronted = isChatFrontedSepLink(
    partSep,
    chatFrontedBridgeSepRe,
    state.frontedSepSeen,
  );
  if (!absorbed && !qualOnly && !cont && state.frontedGroupId >= 0 && canInheritFronted) {
    state.curGroupId = state.frontedGroupId;
    state.frontedGroupId = -1;
    state.frontedSepSeen = false;
    return state.curGroupId;
  }
  const reuse = qualOnly
    ? state.curGroupId >= 0
    : cont && state.prevClauseStart >= 0 && state.curGroupId >= 0;
  if (!absorbed && !reuse) {
    state.curGroupId = groupSeq.next++;
  }
  const resolved = state.curGroupId >= 0 ? state.curGroupId : groupSeq.next++;
  if (!qualOnly) {
    state.frontedGroupId = frontedOcc ? resolved : -1;
    state.frontedSepSeen = false;
  }
  return resolved;
}

/** Updates active scope and returns whether the current metric clause fronts sentence scope. */
export function updateChatOccScope(
  state: ChatScopeState,
  part: ChatParsedPart,
  idx: number,
  nextFronted: boolean,
  absorbed: boolean,
  qualOnly: boolean,
  cont = false,
): boolean {
  const frontedOcc = !absorbed && !qualOnly && isFrontedChatOccScope(part, idx, nextFronted, state);
  if (frontedOcc) {
    const scope = frontedChatOccScopeStems(part, state.carry);
    if (state.scopePending) {
      addChatStems(state.activeScope, scope);
    } else {
      state.activeScope = scope;
      state.scopeOnce = false;
    }
    state.scopePending = true;
  } else if (!qualOnly) {
    if (!state.scopePending && state.scopeOnce && !cont) {
      state.activeScope = new Set();
      state.scopeOnce = false;
    }
    state.scopePending = false;
    state.activeScope = chatContrastSepRe.test(part.sep)
      ? new Set()
      : chatScopeForNonQualPart(state.activeScope, part.stems);
  }
  return frontedOcc;
}
