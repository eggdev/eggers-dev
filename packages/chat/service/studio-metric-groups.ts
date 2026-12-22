import * as StudioMetricLex from '@repo/chat/service/studio-metric-lex';
import * as StudioMetricParen from '@repo/chat/service/studio-metric-paren';
import * as StudioMetricTails from '@repo/chat/service/studio-metric-tails';
import type {
  ChatParsedPart,
  ChatScopeState,
  ChatStemSet,
} from '@repo/chat/service/studio-metric-tails';
import * as StudioMetricVerbs from '@repo/chat/service/studio-metric-verbs';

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
  span: StudioMetricVerbs.createChatSpanCache(),
});

/**
 * Source-group conflict detection and claim-group compatibility checking
 * so separate employer or period scopes cannot be stitched into one chat claim.
 */

const chatContrastSepRe =
  /^(?:compared\s+(?:with|to)|in\s+contrast\s+(?:with|to)|as\s+opposed\s+to|relative\s+to|versus|vs|whereas|instead\s+of|rather\s+than|[.!?]+)$/iu;

const isChatInlineModifierPart = (part: ChatParsedPart): boolean =>
  (part.inParen && !part.parenHasMetric) ||
  (((part.inParen && !StudioMetricVerbs.chatParenBreakSepRe.test(part.sep)) ||
    /^[([]/u.test(part.sep)) &&
    !StudioMetricTails.chatActionVerbRe.test(part.clause) &&
    !StudioMetricTails.chatFiniteVerbRe.test(part.clause));

const chatActionGlobalRe = new RegExp(StudioMetricTails.chatActionVerbRe.source, 'giu');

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
  (StudioMetricTails.chatFrontedPrepClauseRe.test(part.clause) ||
    (part.inParen &&
      !part.parenHasMetric &&
      StudioMetricParen.chatParenEmployerScopeOf(part.clause) !== undefined) ||
    StudioMetricVerbs.isBareChatFrontedScope(
      part.clause,
      part.stems.size,
      idx,
      state.scopePending,
      state.frontedSepSeen,
      nextSep,
      part.inParen,
      part.parenHasMetric,
      StudioMetricParen.isAllGenericChatAgentStems(part.stems),
    )) &&
  nextFronted;

const addChatStems = (t: Set<string>, s: ChatStemSet): void => {
  for (const x of s) {
    t.add(x);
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
  (StudioMetricVerbs.chatEmptyDelimSepRe.test(part.sep) ||
    StudioMetricTails.chatCoordScopeSepRe.test(part.sep) ||
    (part.inParen && !StudioMetricVerbs.chatParenBreakSepRe.test(part.sep)) ||
    (/^[;.!?]+$/u.test(part.sep) && /^[;.!?)\]]+$/u.test(nextSep)));

const canKeepChatFrontedGroup = (
  state: ChatScopeState,
  part: ChatParsedPart,
  isFronted: boolean,
  nextSep: string,
): boolean =>
  !isFronted &&
  (state.frontedGroupId >= 0 || state.scopePending) &&
  (part.stems.size === 0 ||
    StudioMetricVerbs.isChatFrontedSepLink(
      nextSep,
      StudioMetricTails.chatFrontedBridgeSepRe,
      true,
    )) &&
  (state.activeScope.size === 0 ||
    StudioMetricTails.chatScopeForNonQualPart(state.activeScope, part.stems).size > 0) &&
  !StudioMetricVerbs.hasChatClauseActionVerb(part.clause, chatActionGlobalRe) &&
  !StudioMetricVerbs.hasCompletedChatClauseVerb(part.clause, StudioMetricTails.chatFiniteVerbRe) &&
  StudioMetricVerbs.isChatFrontedSepLink(
    part.sep,
    StudioMetricTails.chatFrontedBridgeSepRe,
    state.frontedSepSeen,
  );

const chatClauseBreakSepRe =
  /^(?:;|but|however|though|although|while|whilst|whereas|yet|and|or|nor|because|since|when|whenever|after|before|until|once|so|compared\s+(?:with|to)|in\s+contrast\s+(?:with|to)|as\s+opposed\s+to|relative\s+to|versus|vs|instead\s+of|rather\s+than)$/iu;
const chatTrailingScopePrepRe = /\b(?:at|in|for|across|during|within|on|from)\s+([^()[\]]+)$/iu;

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
  const ppStems = tail ? StudioMetricLex.subjectStemsOf(tail) : undefined;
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
  f: {
    readonly fronted: boolean;
    readonly chained: boolean;
    readonly keep: boolean;
    readonly verb: boolean;
  },
  idx: number,
  nextSep: string,
  nextFronted: boolean,
): void => {
  const allowPp =
    StudioMetricTails.chatFrontedBridgeSepRe.test(nextSep) ||
    (/^[([]+$/u.test(nextSep) && nextFronted);
  if (part.stems.size > 0) {
    state.carry = state.carrySealed ? new Set(state.carry) : state.carry;
    state.carrySealed = false;
    addChatStems(state.carry, part.stems);
    state.sentenceSubjects = state.carry;
  }
  state.carryIsPrep ||= StudioMetricTails.chatFrontedPrepClauseRe.test(part.clause) && !f.verb;
  if (f.fronted) {
    state.activeScope = f.chained ? state.activeScope : new Set();
    addChatStems(state.activeScope, part.stems);
    state.scopePending = true;
    state.scopeOnce = f.chained ? state.scopeOnce : idx > 0 && part.inParen;
  } else if (
    !f.keep &&
    !tryChatTrailingScopePp(state, part, f.verb, allowPp) &&
    part.stems.size > 0
  ) {
    Object.assign(state, { activeScope: new Set(), scopePending: false, scopeOnce: false });
  }
  if (!part.inParen) {
    state.carryHasVerb ||= f.verb;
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
    if (state.frontedGroupId >= 0 && StudioMetricVerbs.chatFrontedSepRe.test(part.sep)) {
      state.frontedSepSeen = true;
    }
    return;
  }
  if (!part.inParen && chatClauseBreakSepRe.test(part.sep)) {
    state.carryHasVerb = false;
  }
  const hasVerb =
    StudioMetricVerbs.hasChatClauseActionVerb(part.clause, chatActionGlobalRe) ||
    StudioMetricVerbs.hasCompletedChatClauseVerb(part.clause, StudioMetricTails.chatFiniteVerbRe);
  const isPrep = StudioMetricTails.chatFrontedPrepClauseRe.test(part.clause);
  if (
    !absorbed &&
    StudioMetricParen.isChatParenAsideClause(
      part,
      state,
      isPrep,
      hasVerb,
      StudioMetricVerbs.chatParenBreakSepRe.test(part.sep),
    )
  ) {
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
    isFronted &&
    state.scopePending &&
    (StudioMetricVerbs.chatFrontedSepRe.test(part.sep) || part.inParen);
  const keepFronted = canKeepChatFrontedGroup(state, part, isFronted, nextSep);
  Object.assign(state, {
    prevClauseStart: -1,
    curGroupId: -1,
    frontedGroupId: chainedFronted || keepFronted ? state.frontedGroupId : -1,
    frontedSepSeen:
      keepFronted &&
      (state.frontedSepSeen || StudioMetricVerbs.chatFrontedOpenSepRe.test(part.sep)),
    chainUntil: [-1, -1],
  });
  StudioMetricVerbs.resetChatSpanCache(state.span);
  const flags = { fronted: isFronted, chained: chainedFronted, keep: keepFronted, verb: hasVerb };
  applyChatEmptyCarry(state, part, flags, idx, nextSep, nextFronted);
}

const advanceChatEmptyFollow = (
  part: ChatParsedPart,
  follow: { sawDelim: boolean; closedParen: boolean },
): void => {
  if (
    StudioMetricVerbs.chatFrontedSepRe.test(part.sep) ||
    (follow.closedParen && /^[([]+$/u.test(part.sep))
  ) {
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
  const out = globalThis.Array.from<boolean>({ length: parsed.length }).fill(false);
  let nextNonEmpty: ChatParsedPart | undefined;
  let nextIdx = -1;
  const follow = { sawDelim: false, closedParen: false };
  for (let i = parsed.length - 1; i >= 0; i -= 1) {
    const part = parsed[i];
    if (nextNonEmpty !== undefined) {
      const inlineNext = isChatInlineModifierPart(nextNonEmpty) && (out[nextIdx] ?? false);
      out[i] = StudioMetricVerbs.isChatFrontedFollow(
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
  !StudioMetricTails.chatActionVerbRe.test(part.clause) &&
  !StudioMetricTails.chatFiniteVerbRe.test(part.clause) &&
  (StudioMetricTails.chatFrontedPrepClauseRe.test(part.clause) ||
    (idx === 0 && part.stems.size <= 3) ||
    state.carryIsPrep) &&
  nextFronted;

/** Extracts scope stems from a fronted chat metric clause without leaking its unit-noun stems. */
function frontedChatOccScopeStems(part: ChatParsedPart, carry: ChatStemSet): Set<string> {
  const unitStems = new Set(
    part.occs.flatMap((occ) => [
      ...occ.nounPairs.map((p) => p.split('|')[1] ?? '').filter(Boolean),
      ...StudioMetricTails.chatUnitTagsOf(occ),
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
  const canInheritFronted = StudioMetricVerbs.isChatFrontedSepLink(
    partSep,
    StudioMetricTails.chatFrontedBridgeSepRe,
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
      Object.assign(state, { activeScope: scope, scopeOnce: false });
    }
    state.scopePending = true;
  } else if (!qualOnly) {
    if (!state.scopePending && state.scopeOnce && !cont) {
      Object.assign(state, { activeScope: new Set(), scopeOnce: false });
    }
    state.scopePending = false;
    state.activeScope = chatContrastSepRe.test(part.sep)
      ? new Set()
      : StudioMetricTails.chatScopeForNonQualPart(state.activeScope, part.stems);
  }
  return frontedOcc;
}
