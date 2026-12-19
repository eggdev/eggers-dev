import type { ChatOccurrence } from '@repo/chat/service/studio-metric-lex';
import {
  chatSharesAny,
  hasMandatoryChatListConflict,
  pushArr,
  reduceChatGidLists,
  sortedUnique,
} from '@repo/chat/service/studio-metric-reduce';
import type { ChatGidList, ChatGroupSummary } from '@repo/chat/service/studio-metric-reduce';
import { chatQualKindOf, chatUnitTagsOf } from '@repo/chat/service/studio-metric-tails';
import type { GroupedChatOccurrence } from '@repo/chat/service/studio-metric-tails';

/**
 * Deduplicated, indexed claim-group compatibility checking for Studio chat
 * metrics so repeated claims scale linearly without quadratic rescans.
 */

type UniqueChatSrc = {
  readonly sample: GroupedChatOccurrence;
  readonly groupIds: Array<number>;
  readonly groupIdSet: Set<number>;
};

export const chatOccHasStem = (occ: GroupedChatOccurrence, s: string): boolean =>
  occ.subjectStems.has(s) || occ.tailStems.has(s) || Boolean(occ.extraTail?.has(s));

export const chatOccHasAnyStem = (occ: GroupedChatOccurrence): boolean =>
  occ.subjectStems.size > 0 || occ.tailStems.size > 0 || (occ.extraTail?.size ?? 0) > 0;

export function chatOccAllStemsIn(
  occ: GroupedChatOccurrence,
  target: GroupedChatOccurrence,
): boolean {
  for (const s of occ.subjectStems) {
    if (!chatOccHasStem(target, s)) {
      return false;
    }
  }
  for (const s of occ.tailStems) {
    if (!chatOccHasStem(target, s)) {
      return false;
    }
  }
  if (occ.extraTail) {
    for (const s of occ.extraTail) {
      if (!chatOccHasStem(target, s)) {
        return false;
      }
    }
  }
  return true;
}

const chatNounTagsOf = (occ: ChatOccurrence): Array<string> =>
  occ.nounPairs.map((p) => p.split('|')[1] ?? '').filter(Boolean);
const chatOccSig = (
  occ: GroupedChatOccurrence,
  extraSigCache: Map<ReadonlySet<string>, string>,
): string => {
  let extraSig = '';
  if (occ.extraTail && occ.extraTail.size > 0) {
    const hit = extraSigCache.get(occ.extraTail);
    extraSig = hit ?? sortedUnique(occ.extraTail);
    if (hit === undefined) {
      extraSigCache.set(occ.extraTail, extraSig);
    }
  }
  return `${occ.digits}\0${occ.plus ? '1' : '0'}\0${occ.rel}\0${sortedUnique(occ.aliasPairs)}\0${sortedUnique(occ.nounPairs)}\0${sortedUnique(occ.subjectStems)}\0${sortedUnique(occ.tailStems)}\0${extraSig}`;
};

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
  const seenExtra = new Map<number, Set<ReadonlySet<string>>>();
  for (const occ of occs) {
    let sum = map.get(occ.groupId);
    if (!sum) {
      sum = {
        id: occ.groupId,
        all: new Set(),
        tails: new Set(),
        periods: new Set(),
        regions: new Set(),
        metrics: [],
      };
      map.set(occ.groupId, sum);
    }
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
    if (occ.extraTail && occ.extraTail.size > 0) {
      let seen = seenExtra.get(occ.groupId);
      if (!seen) {
        seen = new Set();
        seenExtra.set(occ.groupId, seen);
      }
      if (!seen.has(occ.extraTail)) {
        seen.add(occ.extraTail);
        for (const s of occ.extraTail) {
          recordChatStem(sum, s, sum.tails);
        }
      }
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

const canAssignChat = (
  lists: ReadonlyArray<ReadonlyArray<number>>,
  idx: number,
  chosen: ReadonlyArray<number>,
  conflicts: (a: number, b: number) => boolean,
): boolean =>
  idx >= lists.length ||
  (lists[idx] ?? []).some(
    (gid) =>
      !chosen.some((prev) => conflicts(prev, gid)) &&
      canAssignChat(lists, idx + 1, [...chosen, gid], conflicts),
  );

function visitChatOccStems(occ: GroupedChatOccurrence, visit: (s: string) => boolean): boolean {
  for (const s of occ.subjectStems) {
    if (!visit(s)) {
      return false;
    }
  }
  for (const s of occ.tailStems) {
    if (!visit(s)) {
      return false;
    }
  }
  if (occ.extraTail) {
    for (const s of occ.extraTail) {
      if (!visit(s)) {
        return false;
      }
    }
  }
  return true;
}

function indexUniqueChatSources(
  sourceOccs: ReadonlyArray<GroupedChatOccurrence>,
  extraSigCache: Map<ReadonlySet<string>, string>,
) {
  const bySig = new Map<string, UniqueChatSrc>();
  const emptyByDigits = new Map<string, Array<UniqueChatSrc>>();
  const byDigitStem = new Map<string, Array<UniqueChatSrc>>();
  for (const src of sourceOccs) {
    const sig = chatOccSig(src, extraSigCache);
    const existing = bySig.get(sig);
    if (existing) {
      if (!existing.groupIdSet.has(src.groupId)) {
        existing.groupIdSet.add(src.groupId);
        existing.groupIds.push(src.groupId);
      }
      continue;
    }
    const entry: UniqueChatSrc = {
      sample: src,
      groupIds: [src.groupId],
      groupIdSet: new Set([src.groupId]),
    };
    bySig.set(sig, entry);
    if (!chatOccHasAnyStem(src)) {
      pushArr(emptyByDigits, src.digits, entry);
      continue;
    }
    const seen = new Set<string>();
    visitChatOccStems(src, (s) => {
      if (!seen.has(s)) {
        seen.add(s);
        pushArr(byDigitStem, `${src.digits}\0${s}`, entry);
      }
      return true;
    });
  }
  return { emptyByDigits, byDigitStem };
}

function bucketForChatCandidate(
  cand: GroupedChatOccurrence,
  knownStems: ReadonlySet<string>,
  emptyByDigits: ReadonlyMap<string, ReadonlyArray<UniqueChatSrc>>,
  byDigitStem: ReadonlyMap<string, ReadonlyArray<UniqueChatSrc>>,
): ReadonlyArray<UniqueChatSrc> {
  let sawKnown = false;
  let smallest: ReadonlyArray<UniqueChatSrc> | undefined;
  const ok = visitChatOccStems(cand, (s) => {
    if (!knownStems.has(s)) {
      return true;
    }
    sawKnown = true;
    const bucket = byDigitStem.get(`${cand.digits}\0${s}`);
    if (!bucket) {
      return false;
    }
    if (!smallest || bucket.length < smallest.length) {
      smallest = bucket;
    }
    return true;
  });
  if (!ok) {
    return [];
  }
  return sawKnown ? (smallest ?? []) : (emptyByDigits.get(cand.digits) ?? []);
}

function buildChatGidLists(
  entries: ReadonlyArray<ReadonlyArray<UniqueChatSrc>>,
): Array<ChatGidList> {
  const out: Array<ChatGidList> = [];
  for (const srcs of entries) {
    const set = new Set<number>();
    for (const u of srcs) {
      for (const gid of u.groupIds) {
        set.add(gid);
      }
    }
    out.push({ ids: [...set], set });
  }
  return out;
}

function hasCommonChatGid(lists: ReadonlyArray<ChatGidList>): boolean {
  let minList = lists[0];
  for (const list of lists) {
    if (minList && list.ids.length < minList.ids.length) {
      minList = list;
    }
  }
  return minList ? minList.ids.some((gid) => lists.every((l) => l.set.has(gid))) : false;
}

/** Whether any candidate chat claim group mixes numbers from incompatible source groups. */
export function hasIncompatibleChatClaimGroup(
  candOccs: ReadonlyArray<GroupedChatOccurrence>,
  sourceOccs: ReadonlyArray<GroupedChatOccurrence>,
  knownStems: ReadonlySet<string>,
  matches: (cand: GroupedChatOccurrence, src: GroupedChatOccurrence) => boolean,
): boolean {
  const extraSigCache = new Map<ReadonlySet<string>, string>();
  const { emptyByDigits, byDigitStem } = indexUniqueChatSources(sourceOccs, extraSigCache);
  const matchCache = new Map<string, ReadonlyArray<UniqueChatSrc>>();
  const byClaim = new Map<number, Array<ReadonlyArray<UniqueChatSrc>>>();
  const seenByClaim = new Map<number, Set<string>>();
  for (const cand of candOccs) {
    const sig = chatOccSig(cand, extraSigCache);
    let matched = matchCache.get(sig);
    if (!matched) {
      matched = bucketForChatCandidate(cand, knownStems, emptyByDigits, byDigitStem).filter((u) =>
        matches(cand, u.sample),
      );
      matchCache.set(sig, matched);
    }
    if (matched.length === 0) {
      return true;
    }
    if (cand.qualifier !== undefined) {
      continue;
    }
    let seen = seenByClaim.get(cand.groupId);
    if (!seen) {
      seen = new Set();
      seenByClaim.set(cand.groupId, seen);
    }
    if (!seen.has(sig)) {
      seen.add(sig);
      pushArr(byClaim, cand.groupId, matched);
    }
  }
  let summaries: Map<number, ChatGroupSummary> | undefined;
  const conflictCache = new Map<string, boolean>();
  const conflicts = (a: number, b: number): boolean => {
    const key = a < b ? `${a}\0${b}` : `${b}\0${a}`;
    const cached = conflictCache.get(key);
    if (cached !== undefined) {
      return cached;
    }
    const [sa, sb] = [summaries?.get(a), summaries?.get(b)];
    const res = sa !== undefined && sb !== undefined && chatGroupsConflict(sa, sb);
    conflictCache.set(key, res);
    return res;
  };
  for (const entries of byClaim.values()) {
    if (entries.length < 2) {
      continue;
    }
    const gidLists = buildChatGidLists(entries);
    if (hasCommonChatGid(gidLists)) {
      continue;
    }
    summaries ??= summarizeChatGroups(sourceOccs);
    const reduced = reduceChatGidLists(gidLists, summaries);
    if (hasMandatoryChatListConflict(reduced, summaries)) {
      return true;
    }
    const raw = reduced.map((l) => l.ids);
    const ok =
      raw.length <= 8
        ? canAssignChat(raw, 0, [], conflicts)
        : !raw.some((l1, i) =>
            raw.slice(i + 1).some((l2) => l1.every((g1) => l2.every((g2) => conflicts(g1, g2)))),
          );
    if (!ok) {
      return true;
    }
  }
  return false;
}
