import type { ChatOccurrence } from '@repo/chat/service/studio-metric-lex';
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
  hasChatClauseActionVerb,
  hasCompletedChatClauseVerb,
  isBareChatFrontedScope,
  isChatFrontedFollow,
  isChatFrontedSepLink,
} from '@repo/chat/service/studio-metric-verbs';

/**
 * Source-group conflict detection and claim-group compatibility checking
 * so separate employer or period scopes cannot be stitched into one chat claim.
 */

const chatNounTagsOf = (occ: ChatOccurrence): Array<string> =>
  occ.nounPairs.map((p) => p.split('|')[1] ?? '').filter(Boolean);

const chatContrastSepRe =
  /^(?:compared\s+(?:with|to)|in\s+contrast\s+(?:with|to)|as\s+opposed\s+to|relative\s+to|versus|vs|whereas|instead\s+of|rather\s+than)$/iu;

const isChatInlineModifierPart = (part: ChatParsedPart): boolean =>
  /^[([]/u.test(part.sep) &&
  !chatActionVerbRe.test(part.clause) &&
  !chatFiniteVerbRe.test(part.clause);

const chatActionGlobalRe = new RegExp(chatActionVerbRe.source, 'giu');

const isChatFrontedScopeClause = (
  part: ChatParsedPart,
  idx: number,
  nextFronted: boolean,
  scopePending: boolean,
  frontedSepSeen: boolean,
): boolean =>
  part.occs.length === 0 &&
  part.stems.size > 0 &&
  !chatActionVerbRe.test(part.clause) &&
  !chatFiniteVerbRe.test(part.clause) &&
  (chatFrontedPrepClauseRe.test(part.clause) ||
    isBareChatFrontedScope(part.clause, part.stems.size, idx, scopePending, frontedSepSeen)) &&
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
  state.prevHadOccs = absorbed;
  if (absorbed) {
    return;
  }
  const isFronted = isChatFrontedScopeClause(
    part,
    idx,
    nextFronted,
    state.scopePending,
    state.frontedSepSeen,
  );
  const chainedFronted = isFronted && state.scopePending && chatFrontedSepRe.test(part.sep);
  const keepFronted = canKeepChatFrontedGroup(state, part, isFronted, nextSep);
  state.prevClauseStart = -1;
  state.curGroupId = -1;
  state.frontedGroupId = chainedFronted || keepFronted ? state.frontedGroupId : -1;
  state.frontedSepSeen = keepFronted
    ? state.frontedSepSeen || chatFrontedOpenSepRe.test(part.sep)
    : false;
  state.chainUntil = [-1, -1];
  if (part.stems.size > 0) {
    state.carry = state.carrySealed ? new Set(state.carry) : state.carry;
    state.carrySealed = false;
    addChatStems(state.carry, part.stems);
    state.sentenceSubjects = state.carry;
  }
  state.carryIsPrep ||=
    chatFrontedPrepClauseRe.test(part.clause) && !chatActionVerbRe.test(part.clause);
  if (isFronted) {
    state.activeScope = chainedFronted ? state.activeScope : new Set();
    addChatStems(state.activeScope, part.stems);
    state.scopePending = true;
  } else if (part.stems.size > 0 && !keepFronted) {
    state.activeScope = new Set();
    state.scopePending = false;
  }
}

/** Precomputes whether a chat clause is followed by a fronted-scope delimiter in `O(N)`. */
export function computeChatFrontedFollow(
  parsed: ReadonlyArray<ChatParsedPart>,
): ReadonlyArray<boolean> {
  const out = Array.from<boolean>({ length: parsed.length }).fill(false);
  let nextNonEmpty: ChatParsedPart | undefined;
  let nextIdx = -1;
  let sawDelimToNext = false;
  let closedParenBeforeNext = false;
  for (let i = parsed.length - 1; i >= 0; i -= 1) {
    const part = parsed[i];
    if (nextNonEmpty !== undefined) {
      const inlineNext = isChatInlineModifierPart(nextNonEmpty) && (out[nextIdx] ?? false);
      out[i] = isChatFrontedFollow(part, nextNonEmpty.sep, sawDelimToNext, inlineNext);
    }
    if (part && (part.occs.length > 0 || part.stems.size > 0 || part.clause.trim() !== '')) {
      nextNonEmpty = part;
      nextIdx = i;
      sawDelimToNext = false;
      closedParenBeforeNext = /^[)\]]+$/u.test(part.sep);
    } else if (part && chatFrontedSepRe.test(part.sep)) {
      sawDelimToNext = true;
      closedParenBeforeNext = false;
    } else if (part && closedParenBeforeNext && /^[([]+$/u.test(part.sep)) {
      sawDelimToNext = true;
      closedParenBeforeNext = false;
    } else if (part && /^[)\]]+$/u.test(part.sep)) {
      closedParenBeforeNext = true;
    } else if (part && (chatContrastSepRe.test(part.sep) || !/^[;.!?\s]+$/u.test(part.sep))) {
      if (chatContrastSepRe.test(part.sep)) {
        sawDelimToNext = false;
      }
      closedParenBeforeNext = false;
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
    part.occs.flatMap((occ) => [...chatNounTagsOf(occ), ...chatUnitTagsOf(occ)]),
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
): boolean {
  const frontedOcc = !absorbed && !qualOnly && isFrontedChatOccScope(part, idx, nextFronted, state);
  if (frontedOcc) {
    const scope = frontedChatOccScopeStems(part, state.carry);
    if (state.scopePending) {
      addChatStems(state.activeScope, scope);
    } else {
      state.activeScope = scope;
    }
    state.scopePending = true;
  } else if (!qualOnly) {
    state.scopePending = false;
    state.activeScope = chatContrastSepRe.test(part.sep)
      ? new Set()
      : chatScopeForNonQualPart(state.activeScope, part.stems);
  }
  return frontedOcc;
}
