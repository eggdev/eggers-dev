import type { ChatOccurrence } from '@repo/chat/service/studio-metric-lex';
import {
  chatActionVerbRe,
  chatFiniteVerbRe,
  chatFrontedPrepClauseRe,
  chatQualKindOf,
  chatScopeForNonQualPart,
  chatUnitTagsOf,
  unionChatStems,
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

/** Updates chat sentence scope state for clauses with no numeric occurrences. */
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
    chatEmptyDelimSepRe.test(part.sep)
  ) {
    return;
  }
  state.prevHadOccs = absorbed;
  if (absorbed) {
    return;
  }
  state.prevClauseStart = -1;
  state.curGroupId = -1;
  state.frontedGroupId = -1;
  state.chainUntil = -1;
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

/** Precomputes the next non-empty clause after each index in `O(N)`. */
export function computeNextNonEmptyChat(
  parsed: ReadonlyArray<ChatParsedPart>,
): ReadonlyArray<ChatParsedPart | undefined> {
  const out = Array.from<ChatParsedPart | undefined>({ length: parsed.length });
  let next: ChatParsedPart | undefined;
  for (let i = parsed.length - 1; i >= 0; i -= 1) {
    out[i] = next;
    const part = parsed[i];
    if (part && (part.occs.length > 0 || part.stems.size > 0 || part.clause.trim() !== '')) {
      next = part;
    }
  }
  return out;
}

/** Whether a metric-bearing clause (e.g. `At Beta Cloud across 6 regions, ...`) fronts sentence scope. */
const isFrontedChatOccScope = (
  part: ChatParsedPart,
  idx: number,
  nextNonEmpty: ChatParsedPart | undefined,
  state: ChatScopeState,
): boolean =>
  part.occs.some((o) => o.qualifier === undefined) &&
  !chatActionVerbRe.test(part.clause) &&
  !chatFiniteVerbRe.test(part.clause) &&
  (chatFrontedPrepClauseRe.test(part.clause) ||
    (idx === 0 && part.stems.size <= 3) ||
    state.carryIsPrep) &&
  nextNonEmpty !== undefined &&
  /^[)\]]*[,:]$/u.test(nextNonEmpty.sep);

/** Extracts scope stems from a fronted chat metric clause without leaking its unit-noun stems. */
function frontedChatOccScopeStems(part: ChatParsedPart, carry: ChatStemSet): ChatStemSet {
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
  if (
    !absorbed &&
    !qualOnly &&
    !cont &&
    state.frontedGroupId >= 0 &&
    /^[)\]]*[,:]$/u.test(partSep)
  ) {
    state.curGroupId = state.frontedGroupId;
    state.frontedGroupId = -1;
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
  }
  return resolved;
}

/** Updates active scope and returns whether the current metric clause fronts sentence scope. */
export function updateChatOccScope(
  state: ChatScopeState,
  part: ChatParsedPart,
  idx: number,
  nextNonEmpty: ChatParsedPart | undefined,
  absorbed: boolean,
  qualOnly: boolean,
): boolean {
  const frontedOcc =
    !absorbed && !qualOnly && isFrontedChatOccScope(part, idx, nextNonEmpty, state);
  if (frontedOcc) {
    const scope = frontedChatOccScopeStems(part, state.carry);
    state.activeScope = state.scopePending ? unionChatStems(state.activeScope, scope) : scope;
    state.scopePending = true;
  } else if (!qualOnly) {
    state.scopePending = false;
    state.activeScope = chatScopeForNonQualPart(state.activeScope, part.stems);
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
