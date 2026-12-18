import type { ChatOccurrence } from '@repo/chat/service/studio-metric-lex';
import { chatQualKindOf, chatUnitTagsOf } from '@repo/chat/service/studio-metric-tails';
import type { GroupedChatOccurrence } from '@repo/chat/service/studio-metric-tails';

/**
 * Deduplicated, indexed claim-group compatibility checking for Studio chat
 * metrics so repeated claims scale linearly without quadratic rescans.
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

type UniqueChatSrc = {
  readonly sample: GroupedChatOccurrence;
  readonly groupIds: Array<number>;
  readonly groupIdSet: Set<number>;
};

const chatSharesAny = (a: ReadonlySet<string>, b: ReadonlySet<string>): boolean =>
  [...a].some((s) => b.has(s));

const chatNounTagsOf = (occ: ChatOccurrence): Array<string> =>
  occ.nounPairs.map((p) => p.split('|')[1] ?? '').filter(Boolean);

const sortedUnique = (xs: Iterable<string>): string => [...new Set(xs)].toSorted().join('\u0001');

const chatOccSig = (occ: GroupedChatOccurrence): string =>
  `${occ.digits}\0${occ.plus ? '1' : '0'}\0${occ.rel}\0${sortedUnique(occ.aliasPairs)}\0${sortedUnique(occ.nounPairs)}\0${sortedUnique(occ.subjectStems)}\0${sortedUnique(occ.tailStems)}`;

function recordChatStem(sum: ChatGroupSummary, s: string, target: Set<string>): void {
  sum.all.add(s);
  const k = chatQualKindOf(s);
  if (k === 'period') {
    sum.periods.add(s);
  } else {
    (k === 'region' ? sum.regions : target).add(s);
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

function indexUniqueChatSources(sourceOccs: ReadonlyArray<GroupedChatOccurrence>) {
  const bySig = new Map<string, UniqueChatSrc>();
  const emptyByDigits = new Map<string, Array<UniqueChatSrc>>();
  const byDigitStem = new Map<string, Array<UniqueChatSrc>>();
  const pushTo = (map: Map<string, Array<UniqueChatSrc>>, key: string, val: UniqueChatSrc) => {
    const arr = map.get(key);
    if (arr) {
      arr.push(val);
    } else {
      map.set(key, [val]);
    }
  };
  for (const src of sourceOccs) {
    const sig = chatOccSig(src);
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
    if (src.subjectStems.size === 0 && src.tailStems.size === 0) {
      pushTo(emptyByDigits, src.digits, entry);
      continue;
    }
    const seen = new Set<string>();
    for (const s of src.subjectStems) {
      seen.add(s);
      pushTo(byDigitStem, `${src.digits}\0${s}`, entry);
    }
    for (const s of src.tailStems) {
      if (!seen.has(s)) {
        pushTo(byDigitStem, `${src.digits}\0${s}`, entry);
      }
    }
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
  const consider = (s: string) => {
    if (!knownStems.has(s)) {
      return;
    }
    sawKnown = true;
    const bucket = byDigitStem.get(`${cand.digits}\0${s}`);
    if (!bucket) {
      smallest = [];
    } else if (!smallest || bucket.length < smallest.length) {
      smallest = bucket;
    }
  };
  for (const s of cand.subjectStems) {
    consider(s);
    if (smallest?.length === 0) {
      return [];
    }
  }
  for (const s of cand.tailStems) {
    consider(s);
    if (smallest?.length === 0) {
      return [];
    }
  }
  return sawKnown ? (smallest ?? []) : (emptyByDigits.get(cand.digits) ?? []);
}

function buildChatGidLists(entries: ReadonlyArray<ReadonlyArray<UniqueChatSrc>>) {
  return entries.map((srcs) => {
    const ids: Array<number> = [];
    const set = new Set<number>();
    for (const u of srcs) {
      for (const gid of u.groupIds) {
        if (!set.has(gid)) {
          set.add(gid);
          ids.push(gid);
        }
      }
    }
    return { ids, set };
  });
}

function hasCommonChatGid(
  lists: ReadonlyArray<{ readonly ids: Array<number>; readonly set: Set<number> }>,
) {
  let minIdx = 0;
  for (let i = 1; i < lists.length; i += 1) {
    if ((lists[i]?.ids.length ?? 0) < (lists[minIdx]?.ids.length ?? 0)) {
      minIdx = i;
    }
  }
  return (lists[minIdx]?.ids ?? []).some((gid) => lists.every((l) => l.set.has(gid)));
}

/** Whether any candidate chat claim group mixes numbers from incompatible source groups. */
export function hasIncompatibleChatClaimGroup(
  candOccs: ReadonlyArray<GroupedChatOccurrence>,
  sourceOccs: ReadonlyArray<GroupedChatOccurrence>,
  knownStems: ReadonlySet<string>,
  matches: (cand: GroupedChatOccurrence, src: GroupedChatOccurrence) => boolean,
): boolean {
  const { emptyByDigits, byDigitStem } = indexUniqueChatSources(sourceOccs);
  const matchCache = new Map<string, ReadonlyArray<UniqueChatSrc>>();
  const byClaim = new Map<number, Array<ReadonlyArray<UniqueChatSrc>>>();
  const seenByClaim = new Map<number, Set<string>>();
  for (const cand of candOccs) {
    const sig = chatOccSig(cand);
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
    if (seen.has(sig)) {
      continue;
    }
    seen.add(sig);
    const list = byClaim.get(cand.groupId);
    if (list) {
      list.push(matched);
    } else {
      byClaim.set(cand.groupId, [matched]);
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
    summaries ??= summarizeChatGroups(sourceOccs);
    const sa = summaries.get(a);
    const sb = summaries.get(b);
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
    const raw = gidLists.map((l) => l.ids);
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
