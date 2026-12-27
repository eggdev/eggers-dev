import * as StudioMetricHash from '@repo/chat/service/studio-metric-hash';
import * as StudioMetricIndex from '@repo/chat/service/studio-metric-index';
import type { UniqueChatSrc } from '@repo/chat/service/studio-metric-index';
import type { ChatOccurrence } from '@repo/chat/service/studio-metric-lex';
import * as PrepGroundingReduce from '@repo/jobs/contract/prep-grounding-reduce';
import type { GidList, GroupSummary } from '@repo/jobs/contract/prep-grounding-reduce';
import * as PrepGroundingTails from '@repo/jobs/contract/prep-grounding-tails';
import type { GroupedOccurrence } from '@repo/jobs/contract/prep-grounding-tails';

/**
 * Deduplicated, indexed claim-group compatibility checking for Studio chat
 * metrics so repeated claims scale linearly without quadratic rescans.
 */

const chatNounTagsOf = (occ: ChatOccurrence): string[] =>
  occ.nounPairs.map((p) => p.split('|')[1] ?? '').filter(Boolean);

function recordChatStem(sum: GroupSummary, s: string, target: Set<string>): void {
  sum.all.add(s);
  const k = PrepGroundingTails.qualKindOf(s);
  if (k === 'period') {
    sum.periods.add(s);
  } else if (k === 'region') {
    sum.regions.add(s);
  } else {
    target.add(s);
  }
}

function summarizeChatGroups(occs: ReadonlyArray<GroupedOccurrence>): Map<number, GroupSummary> {
  const map = new Map<number, GroupSummary>();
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
      units: new Set(PrepGroundingTails.unitTagsOf(occ)),
      nouns: new Set(chatNounTagsOf(occ)),
      subjects,
    });
  }
  return map;
}

const chatGroupsConflict = (a: GroupSummary, b: GroupSummary): boolean =>
  a.id !== b.id &&
  ((a.periods.size > 0 &&
    b.periods.size > 0 &&
    !PrepGroundingReduce.sharesAny(a.periods, b.periods)) ||
    (a.regions.size > 0 &&
      b.regions.size > 0 &&
      !PrepGroundingReduce.sharesAny(a.regions, b.regions)) ||
    ([...a.tails].some((s) => !b.all.has(s)) && [...b.tails].some((s) => !a.all.has(s))) ||
    a.metrics.some((ma) =>
      b.metrics.some(
        (mb) =>
          ma.digits !== mb.digits &&
          ma.rel === mb.rel &&
          PrepGroundingReduce.sharesAny(ma.units, mb.units) &&
          (PrepGroundingReduce.sharesAny(ma.subjects, mb.subjects) ||
            PrepGroundingReduce.sharesAny(ma.nouns, mb.nouns)),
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

function buildChatGidLists(entries: ReadonlyArray<ReadonlyArray<UniqueChatSrc>>): GidList[] {
  const out: GidList[] = [];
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

function hasCommonChatGid(lists: ReadonlyArray<GidList>): boolean {
  let minList = lists[0];
  for (const list of lists) {
    if (minList && list.ids.length < minList.ids.length) {
      minList = list;
    }
  }
  return minList ? minList.ids.some((gid) => lists.every((l) => l.set.has(gid))) : false;
}

const countChatByGroup = (candOccs: ReadonlyArray<GroupedOccurrence>): Map<number, number> => {
  const counts = new Map<number, number>();
  for (const cand of candOccs) {
    if (cand.qualifier === undefined) {
      counts.set(cand.groupId, (counts.get(cand.groupId) ?? 0) + 1);
    }
  }
  return counts;
};

/** Whether any candidate chat claim group mixes numbers from incompatible source groups. */
export function hasIncompatibleChatClaimGroup(
  candOccs: ReadonlyArray<GroupedOccurrence>,
  sourceOccs: ReadonlyArray<GroupedOccurrence>,
  knownStems: ReadonlySet<string>,
  matches: (cand: GroupedOccurrence, src: GroupedOccurrence) => boolean,
): boolean {
  const hashState = StudioMetricHash.createChatExactHashState();
  const candCache = StudioMetricHash.createChatCandMatchCache();
  const index = StudioMetricIndex.indexUniqueChatSources(
    sourceOccs,
    StudioMetricIndex.collectChatCandStemScope(candOccs),
    hashState,
  );
  const repCacheByDigit = new Map<string, Map<ReadonlySet<string>, string | undefined>>();
  const matchCache = new Map<string, ReadonlyArray<UniqueChatSrc>>();
  const singletonOk = new Map<string, boolean>();
  const groupCounts = countChatByGroup(candOccs);
  const byClaim = new Map<number, ReadonlyArray<UniqueChatSrc>[]>();
  const seenByClaim = new Map<number, Set<string>>();
  for (const cand of candOccs) {
    const info = StudioMetricHash.chatCandMatchInfoOf(cand, knownStems, hashState, candCache);
    if (cand.qualifier !== undefined || (groupCounts.get(cand.groupId) ?? 0) <= 1) {
      const cachedList = matchCache.get(info.sig);
      let ok = cachedList ? cachedList.length > 0 : singletonOk.get(info.sig);
      if (ok === undefined) {
        ok = StudioMetricHash.hasChatSingletonMatch(
          cand,
          info,
          knownStems,
          index,
          repCacheByDigit,
          (u) => matches(cand, u.sample),
        );
        singletonOk.set(info.sig, ok);
      }
      if (!ok) {
        return true;
      }
      continue;
    }
    let matched = matchCache.get(info.sig);
    if (!matched) {
      matched = StudioMetricHash.bucketForChatCandidate(
        cand,
        info,
        knownStems,
        index,
        repCacheByDigit,
      ).filter((u) => matches(cand, u.sample));
      matchCache.set(info.sig, matched);
    }
    if (matched.length === 0) {
      return true;
    }
    let seen = seenByClaim.get(cand.groupId);
    if (!seen) {
      seen = new Set();
      seenByClaim.set(cand.groupId, seen);
    }
    if (!seen.has(info.sig)) {
      seen.add(info.sig);
      PrepGroundingReduce.pushArr(byClaim, cand.groupId, matched);
    }
  }
  let summaries: Map<number, GroupSummary> | undefined;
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
    const reduced = PrepGroundingReduce.reduceGidLists(gidLists, summaries);
    if (PrepGroundingReduce.hasMandatoryListConflict(reduced, summaries)) {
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
