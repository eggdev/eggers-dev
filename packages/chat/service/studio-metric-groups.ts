import * as StudioMetricLex from '@repo/chat/service/studio-metric-lex';
import * as StudioMetricParen from '@repo/chat/service/studio-metric-paren';
import * as PrepGroundingTails from '@repo/jobs/contract/prep-grounding-tails';
import type {
  ParsedClause,
  SentenceScopeState,
  StemSet,
} from '@repo/jobs/contract/prep-grounding-tails';
import * as PrepGroundingVerbs from '@repo/jobs/contract/prep-grounding-verbs';

/** Creates an empty chat sentence scope state with a fresh `ClauseSpanCache`. */
export const createChatScopeState = (): SentenceScopeState => ({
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
  span: PrepGroundingVerbs.createSpanCache(),
});

const chatContrastSepRe =
  /^(?:compared\s+(?:with|to)|in\s+contrast\s+(?:with|to)|as\s+opposed\s+to|relative\s+to|versus|vs|whereas|instead\s+of|rather\s+than|[.!?]+)$/iu;

const isChatInlineModifierPart = (part: ParsedClause): boolean =>
  (part.inParen && !part.parenHasMetric) ||
  (((part.inParen && !PrepGroundingVerbs.parenBreakSepRe.test(part.sep)) ||
    /^[([]/u.test(part.sep)) &&
    !PrepGroundingTails.metricActionVerbRe.test(part.clause) &&
    !PrepGroundingTails.finiteClauseVerbRe.test(part.clause));

const chatActionGlobalRe = new RegExp(PrepGroundingTails.metricActionVerbRe.source, 'giu');

const isChatFrontedScopeClause = (
  part: ParsedClause,
  idx: number,
  nextFronted: boolean,
  state: SentenceScopeState,
  nextSep: string,
  hasVerb: boolean,
): boolean =>
  part.occs.length === 0 &&
  part.stems.size > 0 &&
  !hasVerb &&
  (PrepGroundingTails.frontedPrepClauseRe.test(part.clause) ||
    (part.inParen &&
      !part.parenHasMetric &&
      StudioMetricParen.chatParenEmployerScopeOf(part.clause) !== undefined) ||
    PrepGroundingVerbs.isBareFrontedScope(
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

const addChatStems = (t: Set<string>, s: StemSet): void => {
  for (const x of s) {
    t.add(x);
  }
};

const isSkippedEmptyChatDelim = (
  state: SentenceScopeState,
  part: ParsedClause,
  absorbed: boolean,
  nextSep: string,
) =>
  !absorbed &&
  state.prevHadOccs &&
  part.stems.size === 0 &&
  part.clause.trim() === '' &&
  (PrepGroundingVerbs.emptyDelimSepRe.test(part.sep) ||
    PrepGroundingTails.coordScopeSepRe.test(part.sep) ||
    (part.inParen && !PrepGroundingVerbs.parenBreakSepRe.test(part.sep)) ||
    (/^[;.!?]+$/u.test(part.sep) && /^[;.!?)\]]+$/u.test(nextSep)));

const canKeepChatFrontedGroup = (
  state: SentenceScopeState,
  part: ParsedClause,
  isFronted: boolean,
  nextSep: string,
): boolean =>
  !isFronted &&
  (state.frontedGroupId >= 0 || state.scopePending) &&
  (part.stems.size === 0 ||
    PrepGroundingVerbs.isFrontedSepLink(nextSep, PrepGroundingTails.frontedBridgeSepRe, true)) &&
  (state.activeScope.size === 0 ||
    PrepGroundingTails.scopeForNonQualPart(state.activeScope, part.stems).size > 0) &&
  !PrepGroundingVerbs.hasClauseActionVerb(part.clause, chatActionGlobalRe) &&
  !PrepGroundingVerbs.hasCompletedClauseVerb(part.clause, PrepGroundingTails.finiteClauseVerbRe) &&
  PrepGroundingVerbs.isFrontedSepLink(
    part.sep,
    PrepGroundingTails.frontedBridgeSepRe,
    state.frontedSepSeen,
  );

const chatClauseBreakSepRe =
  /^(?:;|but|however|though|although|while|whilst|whereas|yet|and|or|nor|because|since|when|whenever|after|before|until|once|so|compared\s+(?:with|to)|in\s+contrast\s+(?:with|to)|as\s+opposed\s+to|relative\s+to|versus|vs|instead\s+of|rather\s+than)$/iu;
const chatTrailingScopePrepRe = /\b(?:at|in|for|across|during|within|on|from)\s+([^()[\]]+)$/iu;

const tryChatTrailingScopePp = (
  state: SentenceScopeState,
  part: ParsedClause,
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
  state: SentenceScopeState,
  part: ParsedClause,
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
    PrepGroundingTails.frontedBridgeSepRe.test(nextSep) ||
    (/^[([]+$/u.test(nextSep) && nextFronted);
  if (part.stems.size > 0) {
    state.carry = state.carrySealed ? new Set(state.carry) : state.carry;
    state.carrySealed = false;
    addChatStems(state.carry, part.stems);
    state.sentenceSubjects = state.carry;
  }
  state.carryIsPrep ||= PrepGroundingTails.frontedPrepClauseRe.test(part.clause) && !f.verb;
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
  state: SentenceScopeState,
  part: ParsedClause,
  idx: number,
  nextFronted: boolean,
  absorbed: boolean,
  nextSep = '',
): void {
  if (isSkippedEmptyChatDelim(state, part, absorbed, nextSep)) {
    if (state.frontedGroupId >= 0 && PrepGroundingVerbs.frontedSepRe.test(part.sep)) {
      state.frontedSepSeen = true;
    }
    return;
  }
  if (!part.inParen && chatClauseBreakSepRe.test(part.sep)) {
    state.carryHasVerb = false;
  }
  const hasVerb =
    PrepGroundingVerbs.hasClauseActionVerb(part.clause, chatActionGlobalRe) ||
    PrepGroundingVerbs.hasCompletedClauseVerb(part.clause, PrepGroundingTails.finiteClauseVerbRe);
  const isPrep = PrepGroundingTails.frontedPrepClauseRe.test(part.clause);
  if (
    !absorbed &&
    StudioMetricParen.isChatParenAsideClause(
      part,
      state,
      isPrep,
      hasVerb,
      PrepGroundingVerbs.parenBreakSepRe.test(part.sep),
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
    (PrepGroundingVerbs.frontedSepRe.test(part.sep) || part.inParen);
  const keepFronted = canKeepChatFrontedGroup(state, part, isFronted, nextSep);
  Object.assign(state, {
    prevClauseStart: -1,
    curGroupId: -1,
    frontedGroupId: chainedFronted || keepFronted ? state.frontedGroupId : -1,
    frontedSepSeen:
      keepFronted && (state.frontedSepSeen || PrepGroundingVerbs.frontedOpenSepRe.test(part.sep)),
    chainUntil: [-1, -1],
  });
  PrepGroundingVerbs.resetSpanCache(state.span);
  const flags = { fronted: isFronted, chained: chainedFronted, keep: keepFronted, verb: hasVerb };
  applyChatEmptyCarry(state, part, flags, idx, nextSep, nextFronted);
}

const advanceChatEmptyFollow = (
  part: ParsedClause,
  follow: { sawDelim: boolean; closedParen: boolean },
): void => {
  if (
    PrepGroundingVerbs.frontedSepRe.test(part.sep) ||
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

const isChatFrontedFollow = (
  part: ParsedClause | undefined,
  nextSep: string,
  sawDelim: boolean,
  inlineNext: boolean,
  closedParen = false,
): boolean =>
  sawDelim ||
  PrepGroundingVerbs.frontedSepRe.test(nextSep) ||
  PrepGroundingVerbs.isEnclosedFrontedClose(
    part?.sep ?? '',
    (part?.occs.length ?? 0) > 0,
    nextSep,
    Boolean(part?.inParen),
    closedParen,
  ) ||
  inlineNext;

/** Precomputes whether a chat clause is followed by a fronted-scope delimiter in `O(N)`. */
export function computeChatFrontedFollow(
  parsed: ReadonlyArray<ParsedClause>,
): ReadonlyArray<boolean> {
  const out = globalThis.Array.from<boolean>({ length: parsed.length }).fill(false);
  let nextNonEmpty: ParsedClause | undefined;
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
  part: ParsedClause,
  idx: number,
  nextFronted: boolean,
  state: SentenceScopeState,
): boolean =>
  part.occs.some((o) => o.qualifier === undefined) &&
  !PrepGroundingTails.metricActionVerbRe.test(part.clause) &&
  !PrepGroundingTails.finiteClauseVerbRe.test(part.clause) &&
  (PrepGroundingTails.frontedPrepClauseRe.test(part.clause) ||
    (idx === 0 && part.stems.size <= 3) ||
    state.carryIsPrep) &&
  nextFronted;

/** Extracts scope stems from a fronted chat metric clause without leaking its unit-noun stems. */
function frontedChatOccScopeStems(part: ParsedClause, carry: StemSet): Set<string> {
  const unitStems = new Set(
    part.occs.flatMap((occ) => [
      ...occ.nounPairs.map((p) => p.split('|')[1] ?? '').filter(Boolean),
      ...PrepGroundingTails.unitTagsOf(occ),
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
  state: SentenceScopeState,
  partSep: string,
  absorbed: boolean,
  qualOnly: boolean,
  cont: boolean,
  frontedOcc: boolean,
  groupSeq: { next: number },
): number {
  const canInheritFronted = PrepGroundingVerbs.isFrontedSepLink(
    partSep,
    PrepGroundingTails.frontedBridgeSepRe,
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
  state: SentenceScopeState,
  part: ParsedClause,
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
      : PrepGroundingTails.scopeForNonQualPart(state.activeScope, part.stems);
  }
  return frontedOcc;
}
