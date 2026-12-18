import { stripChatSubjectNpForVerbCheck } from '@repo/chat/service/studio-metric-lex';
import type { ChatOccurrence } from '@repo/chat/service/studio-metric-lex';
import {
  chatActionVerbRe,
  chatCoordScopeSepRe,
  chatFiniteVerbRe,
  chatFrontedBridgeSepRe,
  chatFrontedPrepClauseRe,
  chatFrontedSepRe,
  chatQualKindOf,
  chatScopeForNonQualPart,
  chatUnitTagsOf,
} from '@repo/chat/service/studio-metric-tails';
import type {
  ChatParsedPart,
  ChatScopeState,
  ChatStemSet,
  GroupedChatOccurrence,
} from '@repo/chat/service/studio-metric-tails';

/**
 * Source-group conflict detection and claim-group compatibility checking
 * so separate employer or period scopes cannot be stitched into one chat claim.
 */

type ChatMetricSig = {
  readonly digits: string;
  readonly rel: string;
  readonly units: Set<string>;
  readonly nouns: Set<string>;
  readonly subjects: Set<string>;
};

type ChatGroupSummary = {
  readonly id: number;
  readonly all: Set<string>;
  readonly tails: Set<string>;
  readonly periods: Set<string>;
  readonly regions: Set<string>;
  readonly metrics: Array<ChatMetricSig>;
};

const chatSharesAny = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean =>
  [...a].some((s) => b.has(s));

const chatNounTagsOf = (occ: ChatOccurrence): Array<string> =>
  occ.nounPairs.map((p) => p.split('|')[1] ?? '').filter(Boolean);

function recordChatStem(sum: ChatGroupSummary, s: string, target: Set<string>): void {
  sum.all.add(s);
  const k = chatQualKindOf(s);
  if (k === 'period') {
    sum.periods.add(s);
  } else if (k === 'region') {
    sum.regions.add(s);
  } else {
    target.add(s);
  }
}

function summarizeChatGroups(
  occs: ReadonlyArray<GroupedChatOccurrence>,
): Map<number, ChatGroupSummary> {
  const map = new Map<number, ChatGroupSummary>();
  for (const occ of occs) {
    const sum = map.get(occ.groupId) ?? {
      id: occ.groupId,
      all: new Set(),
      tails: new Set(),
      periods: new Set(),
      regions: new Set(),
      metrics: [],
    };
    map.set(occ.groupId, sum);
    if (occ.qualifier !== undefined) {
      recordChatStem(sum, occ.qualifier, new Set());
      continue;
    }
    const subjects = new Set<string>();
    for (const s of occ.subjectStems) {
      recordChatStem(sum, s, subjects);
    }
    for (const s of occ.tailStems) {
      recordChatStem(sum, s, sum.tails);
    }
    sum.metrics.push({
      digits: occ.digits,
      rel: occ.rel,
      units: new Set(chatUnitTagsOf(occ)),
      nouns: new Set(chatNounTagsOf(occ)),
      subjects,
    });
  }
  return map;
}

const chatGroupsConflict = (a: ChatGroupSummary, b: ChatGroupSummary): boolean =>
  a.id !== b.id &&
  ((a.periods.size > 0 && b.periods.size > 0 && !chatSharesAny(a.periods, b.periods)) ||
    (a.regions.size > 0 && b.regions.size > 0 && !chatSharesAny(a.regions, b.regions)) ||
    ([...a.tails].some((s) => !b.all.has(s)) && [...b.tails].some((s) => !a.all.has(s))) ||
    a.metrics.some((ma) =>
      b.metrics.some(
        (mb) =>
          ma.digits !== mb.digits &&
          ma.rel === mb.rel &&
          chatSharesAny(ma.units, mb.units) &&
          (chatSharesAny(ma.subjects, mb.subjects) || chatSharesAny(ma.nouns, mb.nouns)),
      ),
    ));

function canAssignChat(
  lists: ReadonlyArray<ReadonlyArray<number>>,
  idx: number,
  chosen: ReadonlyArray<number>,
  conflicts: (a: number, b: number) => boolean,
): boolean {
  if (idx >= lists.length) {
    return true;
  }
  return (lists[idx] ?? []).some(
    (gid) =>
      !chosen.some((prev) => conflicts(prev, gid)) &&
      canAssignChat(lists, idx + 1, [...chosen, gid], conflicts),
  );
}

const chatEmptyDelimSepRe = /^[([)\]]*(?:[,–—:/|]|-{1,2})$|^[([)\]]+$/u;
const chatContrastSepRe =
  /^(?:compared\s+(?:with|to)|in\s+contrast\s+(?:with|to)|as\s+opposed\s+to|relative\s+to|versus|vs|whereas|instead\s+of|rather\s+than)$/iu;

const isChatInlineModifierPart = (part: ChatParsedPart): boolean =>
  /^[([\]]/u.test(part.sep) &&
  !chatActionVerbRe.test(part.clause) &&
  !chatFiniteVerbRe.test(part.clause);

const isChatFrontedScopeClause = (
  part: ChatParsedPart,
  idx: number,
  nextFronted: boolean,
  scopePending: boolean,
): boolean =>
  part.occs.length === 0 &&
  part.stems.size > 0 &&
  !chatActionVerbRe.test(part.clause) &&
  !chatFiniteVerbRe.test(part.clause) &&
  (chatFrontedPrepClauseRe.test(part.clause) ||
    ((idx === 0 || scopePending) && part.stems.size <= 3)) &&
  nextFronted;

const addChatStems = (target: Set<string>, src: ChatStemSet): void => {
  for (const s of src) {
    target.add(s);
  }
};

const isSkippedEmptyChatDelim = (state: ChatScopeState, part: ChatParsedPart, absorbed: boolean) =>
  !absorbed &&
  state.prevHadOccs &&
  part.stems.size === 0 &&
  part.clause.trim() === '' &&
  (chatEmptyDelimSepRe.test(part.sep) || chatCoordScopeSepRe.test(part.sep));

const chatNonAuxFiniteRe =
  /\b(?:became|becomes|remain(?:s|ed)?|seem(?:s|ed)?|appear(?:s|ed)?|grew|rose|fell|dropped|jumped|climbed|stayed|kept|hit|reached|exceeded|surpassed)\b/iu;
const chatEndsWithAuxRe =
  /\b(?:have|has|had|am|is|are|was|were|be|been|do|does|did|will|would|can|could|may|might|shall|should|must)$/iu;
const chatPronounActionRe = /\b(?:i|we|they|he|she)\s+[a-z'’-]{3,}(?:ed|ing)\b/iu;
const hasCompletedChatClauseVerb = (clause: string): boolean =>
  chatPronounActionRe.test(clause) ||
  (chatFiniteVerbRe.test(clause) &&
    (chatNonAuxFiniteRe.test(clause) || !chatEndsWithAuxRe.test(clause.trim())));

const canKeepChatFrontedGroup = (
  state: ChatScopeState,
  part: ChatParsedPart,
  isFronted: boolean,
  nextSep: string,
): boolean =>
  !isFronted &&
  (state.frontedGroupId >= 0 || state.scopePending) &&
  (part.stems.size === 0 ||
    chatFrontedBridgeSepRe.test(nextSep) ||
    chatFrontedSepRe.test(nextSep)) &&
  (state.activeScope.size === 0 ||
    chatScopeForNonQualPart(state.activeScope, part.stems).size > 0) &&
  !chatActionVerbRe.test(stripChatSubjectNpForVerbCheck(part.clause, state.frontedSepSeen)) &&
  !hasCompletedChatClauseVerb(part.clause) &&
  (chatFrontedSepRe.test(part.sep) ||
    (state.frontedSepSeen && chatFrontedBridgeSepRe.test(part.sep)));

/** Updates chat sentence scope state for clauses with no numeric occurrences. */
export function applyChatEmptyScopePart(
  state: ChatScopeState,
  part: ChatParsedPart,
  idx: number,
  nextFronted: boolean,
  absorbed: boolean,
  nextSep = '',
): void {
  if (isSkippedEmptyChatDelim(state, part, absorbed)) {
    if (state.frontedGroupId >= 0 && chatFrontedSepRe.test(part.sep)) {
      state.frontedSepSeen = true;
    }
    return;
  }
  state.prevHadOccs = absorbed;
  if (absorbed) {
    return;
  }
  const isFronted = isChatFrontedScopeClause(part, idx, nextFronted, state.scopePending);
  const chainedFronted = isFronted && state.scopePending && chatFrontedSepRe.test(part.sep);
  const keepFronted = canKeepChatFrontedGroup(state, part, isFronted, nextSep);
  state.prevClauseStart = -1;
  state.curGroupId = -1;
  state.frontedGroupId = chainedFronted || keepFronted ? state.frontedGroupId : -1;
  state.frontedSepSeen = keepFronted
    ? state.frontedSepSeen || chatFrontedSepRe.test(part.sep)
    : false;
  state.chainUntil = -1;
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
  for (let i = parsed.length - 1; i >= 0; i -= 1) {
    if (nextNonEmpty !== undefined) {
      out[i] =
        sawDelimToNext ||
        chatFrontedSepRe.test(nextNonEmpty.sep) ||
        (isChatInlineModifierPart(nextNonEmpty) && (out[nextIdx] ?? false));
    }
    const part = parsed[i];
    if (part && (part.occs.length > 0 || part.stems.size > 0 || part.clause.trim() !== '')) {
      nextNonEmpty = part;
      nextIdx = i;
      sawDelimToNext = false;
    } else if (part && chatFrontedSepRe.test(part.sep)) {
      sawDelimToNext = true;
    } else if (part && chatContrastSepRe.test(part.sep)) {
      sawDelimToNext = false;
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
  const canInheritFronted =
    chatFrontedSepRe.test(partSep) ||
    (state.frontedSepSeen && chatFrontedBridgeSepRe.test(partSep));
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
      for (const s of scope) {
        state.activeScope.add(s);
      }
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

/** Whether any candidate chat claim group mixes numbers from incompatible source groups. */
export function hasIncompatibleChatClaimGroup(
  candOccs: ReadonlyArray<GroupedChatOccurrence>,
  sourceOccs: ReadonlyArray<GroupedChatOccurrence>,
  matches: (cand: GroupedChatOccurrence, src: GroupedChatOccurrence) => boolean,
): boolean {
  const byClaim = new Map<number, Array<ReadonlyArray<number>>>();
  for (const cand of candOccs) {
    const gids = [...new Set(sourceOccs.filter((s) => matches(cand, s)).map((s) => s.groupId))];
    if (gids.length === 0) {
      return true;
    }
    if (cand.qualifier === undefined) {
      byClaim.set(cand.groupId, [...(byClaim.get(cand.groupId) ?? []), gids]);
    }
  }
  let summaries: Map<number, ChatGroupSummary> | undefined;
  const conflicts = (a: number, b: number): boolean => {
    summaries ??= summarizeChatGroups(sourceOccs);
    const sa = summaries.get(a);
    const sb = summaries.get(b);
    return sa !== undefined && sb !== undefined && chatGroupsConflict(sa, sb);
  };
  for (const lists of byClaim.values()) {
    if (lists.length < 2) {
      continue;
    }
    if (lists[0]?.some((gid) => lists.slice(1).every((other) => other.includes(gid)))) {
      continue;
    }
    const ok =
      lists.length <= 8
        ? canAssignChat(lists, 0, [], conflicts)
        : !lists.some((l1, i) =>
            lists.slice(i + 1).some((l2) => l1.every((g1) => l2.every((g2) => conflicts(g1, g2)))),
          );
    if (!ok) {
      return true;
    }
  }
  return false;
}
