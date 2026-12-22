import * as PrepGroundingHash from '@repo/jobs/contract/prep-grounding-hash';
import * as PrepGroundingIndex from '@repo/jobs/contract/prep-grounding-index';
import type { UniqueSrc } from '@repo/jobs/contract/prep-grounding-index';
import type { NumberOccurrence } from '@repo/jobs/contract/prep-grounding-lex';
import * as PrepGroundingReduce from '@repo/jobs/contract/prep-grounding-reduce';
import type { GidList, GroupSummary } from '@repo/jobs/contract/prep-grounding-reduce';
import * as PrepGroundingTails from '@repo/jobs/contract/prep-grounding-tails';
import type { GroupedOccurrence, StemSet } from '@repo/jobs/contract/prep-grounding-tails';

/**
 * Deduplicated, indexed claim-group compatibility checking so repeated metrics
 * scale linearly without quadratic candidate-by-source or prefix rescans.
 */

const nounTagsOf = (occ: NumberOccurrence): string[] =>
  occ.nounPairs.map((p) => p.split('|')[1] ?? '').filter(Boolean);

function recordStem(sum: GroupSummary, s: string, target: Set<string>): void {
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

function summarizeGroups(occs: ReadonlyArray<GroupedOccurrence>): Map<number, GroupSummary> {
  const map = new Map<number, GroupSummary>();
  const seenExtra = new Map<number, Set<StemSet>>();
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
      recordStem(sum, occ.qualifier, new Set());
      continue;
    }
    const subjects = new Set<string>();
    for (const s of occ.subjectStems) {
      recordStem(sum, s, subjects);
    }
    for (const s of occ.tailStems) {
      recordStem(sum, s, sum.tails);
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
          recordStem(sum, s, sum.tails);
        }
      }
    }
    sum.metrics.push({
      digits: occ.digits,
      rel: occ.rel,
      units: new Set(PrepGroundingTails.unitTagsOf(occ)),
      nouns: new Set(nounTagsOf(occ)),
      subjects,
    });
  }
  return map;
}

const groupsConflict = (a: GroupSummary, b: GroupSummary): boolean =>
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

const canAssign = (
  lists: ReadonlyArray<ReadonlyArray<number>>,
  idx: number,
  chosen: ReadonlyArray<number>,
  conflicts: (a: number, b: number) => boolean,
): boolean =>
  idx >= lists.length ||
  (lists[idx] ?? []).some(
    (gid) =>
      !chosen.some((prev) => conflicts(prev, gid)) &&
      canAssign(lists, idx + 1, [...chosen, gid], conflicts),
  );

function buildGidLists(entries: ReadonlyArray<ReadonlyArray<UniqueSrc>>): GidList[] {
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

function hasCommonGid(lists: ReadonlyArray<GidList>): boolean {
  let minList = lists[0];
  for (const list of lists) {
    if (minList && list.ids.length < minList.ids.length) {
      minList = list;
    }
  }
  return minList ? minList.ids.some((gid) => lists.every((l) => l.set.has(gid))) : false;
}

const boundRels = new Set(
  'under over at-most at-least approx-under approx-over approx-at-most approx-at-least not-equal approx plus-minus within'.split(
    ' ',
  ),
);

/** Whether candidate relation `c` is compatible with source relation `s`. */
export const relMatches = (c: string, s: string) =>
  (c === '' && !boundRels.has(s)) ||
  c === s ||
  (c === 'at' && s === 'to') ||
  (c === 'equal' && s === '');

/** Advances `cur` monotonically to the next occurrence after `idx` carrying subject stems. */
export function nextIntraStems(
  occs: ReadonlyArray<NumberOccurrence>,
  cur: { i: number },
  idx: number,
): StemSet | undefined {
  cur.i = Math.max(cur.i, idx + 1);
  while (cur.i < occs.length && occs[cur.i]?.subjectStems.size === 0) {
    cur.i += 1;
  }
  return occs[cur.i]?.subjectStems;
}

const countByGroup = (candOccs: ReadonlyArray<GroupedOccurrence>): Map<number, number> => {
  const counts = new Map<number, number>();
  for (const cand of candOccs) {
    if (cand.qualifier === undefined) {
      counts.set(cand.groupId, (counts.get(cand.groupId) ?? 0) + 1);
    }
  }
  return counts;
};

/** Whether any candidate claim group mixes numbers from incompatible source groups. */
export function hasIncompatibleClaimGroup(
  candOccs: ReadonlyArray<GroupedOccurrence>,
  sourceOccs: ReadonlyArray<GroupedOccurrence>,
  knownStems: ReadonlySet<string>,
  matches: (cand: GroupedOccurrence, src: GroupedOccurrence) => boolean,
): boolean {
  const hashState = PrepGroundingHash.createExactHashState();
  const candCache = PrepGroundingHash.createCandMatchCache();
  const index = PrepGroundingIndex.indexUniqueSources(
    sourceOccs,
    PrepGroundingIndex.collectCandStemScope(candOccs),
    hashState,
  );
  const repCacheByDigit = new Map<string, Map<ReadonlySet<string>, string | undefined>>();
  const matchCache = new Map<string, ReadonlyArray<UniqueSrc>>();
  const singletonOk = new Map<string, boolean>();
  const groupCounts = countByGroup(candOccs);
  const byClaim = new Map<number, ReadonlyArray<UniqueSrc>[]>();
  const seenByClaim = new Map<number, Set<string>>();
  for (const cand of candOccs) {
    const info = PrepGroundingHash.candMatchInfoOf(cand, knownStems, hashState, candCache);
    if (cand.qualifier !== undefined || (groupCounts.get(cand.groupId) ?? 0) <= 1) {
      const cachedList = matchCache.get(info.sig);
      let ok = cachedList ? cachedList.length > 0 : singletonOk.get(info.sig);
      if (ok === undefined) {
        ok = PrepGroundingHash.hasSingletonMatch(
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
      matched = PrepGroundingHash.bucketForCandidate(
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
    const res = sa !== undefined && sb !== undefined && groupsConflict(sa, sb);
    conflictCache.set(key, res);
    return res;
  };
  for (const entries of byClaim.values()) {
    if (entries.length < 2) {
      continue;
    }
    const gidLists = buildGidLists(entries);
    if (hasCommonGid(gidLists)) {
      continue;
    }
    summaries ??= summarizeGroups(sourceOccs);
    const reduced = PrepGroundingReduce.reduceGidLists(gidLists, summaries);
    if (PrepGroundingReduce.hasMandatoryListConflict(reduced, summaries)) {
      return true;
    }
    const raw = reduced.map((l) => l.ids);
    const ok =
      raw.length <= 8
        ? canAssign(raw, 0, [], conflicts)
        : !raw.some((l1, i) =>
            raw.slice(i + 1).some((l2) => l1.every((g1) => l2.every((g2) => conflicts(g1, g2)))),
          );
    if (!ok) {
      return true;
    }
  }
  return false;
}
