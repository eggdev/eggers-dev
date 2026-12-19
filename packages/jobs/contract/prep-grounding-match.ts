import {
  candMatchInfoOf,
  createCandMatchCache,
  createExactHashState,
  occSigOf,
  srcExactKeyOf,
} from '@repo/jobs/contract/prep-grounding-hash';
import type { CandMatchInfo, ExactHashState } from '@repo/jobs/contract/prep-grounding-hash';
import type { NumberOccurrence } from '@repo/jobs/contract/prep-grounding-lex';
import {
  hasMandatoryListConflict,
  pushArr,
  reduceGidLists,
  sharesAny,
} from '@repo/jobs/contract/prep-grounding-reduce';
import type { GidList, GroupSummary } from '@repo/jobs/contract/prep-grounding-reduce';
import { getExtraRep, occHasAnyStem } from '@repo/jobs/contract/prep-grounding-rel';
import { qualKindOf, unitTagsOf } from '@repo/jobs/contract/prep-grounding-tails';
import type { GroupedOccurrence, StemSet } from '@repo/jobs/contract/prep-grounding-tails';

/**
 * Deduplicated, indexed claim-group compatibility checking so repeated metrics
 * scale linearly without quadratic candidate-by-source or prefix rescans.
 */

type UniqueSrc = {
  readonly sample: GroupedOccurrence;
  readonly groupIds: Array<number>;
  readonly groupIdSet: Set<number>;
};

const nounTagsOf = (occ: NumberOccurrence): Array<string> =>
  occ.nounPairs.map((p) => p.split('|')[1] ?? '').filter(Boolean);

function recordStem(sum: GroupSummary, s: string, target: Set<string>): void {
  sum.all.add(s);
  const k = qualKindOf(s);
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
      units: new Set(unitTagsOf(occ)),
      nouns: new Set(nounTagsOf(occ)),
      subjects,
    });
  }
  return map;
}

const groupsConflict = (a: GroupSummary, b: GroupSummary): boolean =>
  a.id !== b.id &&
  ((a.periods.size > 0 && b.periods.size > 0 && !sharesAny(a.periods, b.periods)) ||
    (a.regions.size > 0 && b.regions.size > 0 && !sharesAny(a.regions, b.regions)) ||
    ([...a.tails].some((s) => !b.all.has(s)) && [...b.tails].some((s) => !a.all.has(s))) ||
    a.metrics.some((ma) =>
      b.metrics.some(
        (mb) =>
          ma.digits !== mb.digits &&
          ma.rel === mb.rel &&
          sharesAny(ma.units, mb.units) &&
          (sharesAny(ma.subjects, mb.subjects) || sharesAny(ma.nouns, mb.nouns)),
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

type SrcIndex = {
  readonly emptyByDigits: Map<string, Array<UniqueSrc>>;
  readonly byDigitOwnStem: Map<string, Array<UniqueSrc>>;
  readonly extraBySetAndDigit: Map<StemSet, Map<string, Array<UniqueSrc>>>;
  readonly extraSetsByStem: Map<string, Array<StemSet>>;
  readonly exactByDigitHash: Map<string, Array<UniqueSrc>>;
};

function indexUniqueSources(
  sourceOccs: ReadonlyArray<GroupedOccurrence>,
  extraSigCache: Map<StemSet, string>,
  candDigits: ReadonlySet<string>,
  hashState: ExactHashState,
): SrcIndex {
  const bySig = new Map<string, UniqueSrc>();
  const emptyByDigits = new Map<string, Array<UniqueSrc>>();
  const byDigitOwnStem = new Map<string, Array<UniqueSrc>>();
  const extraBySetAndDigit = new Map<StemSet, Map<string, Array<UniqueSrc>>>();
  const extraSetsByStem = new Map<string, Array<StemSet>>();
  const exactByDigitHash = new Map<string, Array<UniqueSrc>>();
  const seenExtraSets = new Set<StemSet>();
  for (const src of sourceOccs) {
    if (!candDigits.has(src.digits)) {
      continue;
    }
    const sig = occSigOf(src, extraSigCache);
    const existing = bySig.get(sig);
    if (existing) {
      if (!existing.groupIdSet.has(src.groupId)) {
        existing.groupIdSet.add(src.groupId);
        existing.groupIds.push(src.groupId);
      }
      continue;
    }
    const entry: UniqueSrc = {
      sample: src,
      groupIds: [src.groupId],
      groupIdSet: new Set([src.groupId]),
    };
    bySig.set(sig, entry);
    if (!occHasAnyStem(src)) {
      pushArr(emptyByDigits, src.digits, entry);
      continue;
    }
    pushArr(exactByDigitHash, srcExactKeyOf(src, hashState), entry);
    for (const s of new Set([...src.subjectStems, ...src.tailStems])) {
      pushArr(byDigitOwnStem, `${src.digits}\0${s}`, entry);
    }
    if (src.extraTail && src.extraTail.size > 0) {
      let byDigit = extraBySetAndDigit.get(src.extraTail);
      if (!byDigit) {
        byDigit = new Map();
        extraBySetAndDigit.set(src.extraTail, byDigit);
      }
      pushArr(byDigit, src.digits, entry);
      if (!seenExtraSets.has(src.extraTail)) {
        seenExtraSets.add(src.extraTail);
        for (const s of src.extraTail) {
          pushArr(extraSetsByStem, s, src.extraTail);
        }
      }
    }
  }
  return { emptyByDigits, byDigitOwnStem, extraBySetAndDigit, extraSetsByStem, exactByDigitHash };
}

const countBucket = (index: SrcIndex, digits: string, stem: string): number => {
  let count = index.byDigitOwnStem.get(`${digits}\0${stem}`)?.length ?? 0;
  for (const set of index.extraSetsByStem.get(stem) ?? []) {
    count += index.extraBySetAndDigit.get(set)?.get(digits)?.length ?? 0;
  }
  return count;
};

function materializeBucket(index: SrcIndex, digits: string, stem: string): Array<UniqueSrc> {
  const arrays: Array<Array<UniqueSrc>> = [];
  const own = index.byDigitOwnStem.get(`${digits}\0${stem}`);
  if (own && own.length > 0) {
    arrays.push(own);
  }
  for (const set of index.extraSetsByStem.get(stem) ?? []) {
    const arr = index.extraBySetAndDigit.get(set)?.get(digits);
    if (arr && arr.length > 0) {
      arrays.push(arr);
    }
  }
  if (arrays.length === 0) {
    return [];
  }
  if (arrays.length === 1) {
    return arrays[0] ?? [];
  }
  const seen = new Set<UniqueSrc>();
  for (const arr of arrays) {
    for (const u of arr) {
      seen.add(u);
    }
  }
  return [...seen];
}

function bucketForCandidate(
  cand: GroupedOccurrence,
  candInfo: CandMatchInfo,
  knownStems: ReadonlySet<string>,
  index: SrcIndex,
  repCache: Map<StemSet, string | undefined>,
): ReadonlyArray<UniqueSrc> {
  if (candInfo.hasUnbacked) {
    return candInfo.knownSize === 0
      ? (index.emptyByDigits.get(cand.digits) ?? [])
      : (index.exactByDigitHash.get(candInfo.exactKey) ?? []);
  }
  let bestStem: string | undefined;
  let bestCount = Number.POSITIVE_INFINITY;
  const check = (s: string): boolean => {
    const count = countBucket(index, cand.digits, s);
    if (count === 0) {
      return false;
    }
    if (count < bestCount) {
      bestStem = s;
      bestCount = count;
    }
    return true;
  };
  for (const s of [...cand.subjectStems, ...cand.tailStems]) {
    if (knownStems.has(s) && !check(s)) {
      return [];
    }
  }
  if (cand.extraTail && cand.extraTail.size > 0) {
    const rep = getExtraRep(cand.extraTail, knownStems, index.extraSetsByStem, repCache);
    if (rep !== undefined && !check(rep)) {
      return [];
    }
  }
  return bestStem === undefined
    ? (index.emptyByDigits.get(cand.digits) ?? [])
    : materializeBucket(index, cand.digits, bestStem);
}

function buildGidLists(entries: ReadonlyArray<ReadonlyArray<UniqueSrc>>): Array<GidList> {
  const out: Array<GidList> = [];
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

/** Whether any candidate claim group mixes numbers from incompatible source groups. */
export function hasIncompatibleClaimGroup(
  candOccs: ReadonlyArray<GroupedOccurrence>,
  sourceOccs: ReadonlyArray<GroupedOccurrence>,
  knownStems: ReadonlySet<string>,
  matches: (cand: GroupedOccurrence, src: GroupedOccurrence) => boolean,
): boolean {
  const hashState = createExactHashState();
  const candCache = createCandMatchCache();
  const index = indexUniqueSources(
    sourceOccs,
    new Map<StemSet, string>(),
    new Set(candOccs.map((c) => c.digits)),
    hashState,
  );
  const repCache = new Map<StemSet, string | undefined>();
  const matchCache = new Map<string, ReadonlyArray<UniqueSrc>>();
  const byClaim = new Map<number, Array<ReadonlyArray<UniqueSrc>>>();
  const seenByClaim = new Map<number, Set<string>>();
  for (const cand of candOccs) {
    const info = candMatchInfoOf(cand, knownStems, hashState, candCache);
    let matched = matchCache.get(info.sig);
    if (!matched) {
      matched = bucketForCandidate(cand, info, knownStems, index, repCache).filter((u) =>
        matches(cand, u.sample),
      );
      matchCache.set(info.sig, matched);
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
    if (!seen.has(info.sig)) {
      seen.add(info.sig);
      pushArr(byClaim, cand.groupId, matched);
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
    const reduced = reduceGidLists(gidLists, summaries);
    if (hasMandatoryListConflict(reduced, summaries)) {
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
