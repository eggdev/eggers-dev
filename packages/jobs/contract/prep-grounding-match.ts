import type { NumberOccurrence } from '@repo/jobs/contract/prep-grounding-lex';
import {
  hasMandatoryListConflict,
  pushArr,
  reduceGidLists,
  sharesAny,
  sortedUnique,
} from '@repo/jobs/contract/prep-grounding-reduce';
import type { GidList, GroupSummary } from '@repo/jobs/contract/prep-grounding-reduce';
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
const occSig = (occ: GroupedOccurrence): string =>
  `${occ.digits}\0${occ.plus ? '1' : '0'}\0${occ.rel}\0${sortedUnique(occ.aliasPairs)}\0${sortedUnique(occ.nounPairs)}\0${sortedUnique(occ.subjectStems)}\0${sortedUnique(occ.tailStems)}`;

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

function indexUniqueSources(sourceOccs: ReadonlyArray<GroupedOccurrence>) {
  const bySig = new Map<string, UniqueSrc>();
  const emptyByDigits = new Map<string, Array<UniqueSrc>>();
  const byDigitStem = new Map<string, Array<UniqueSrc>>();
  for (const src of sourceOccs) {
    const sig = occSig(src);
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
    if (src.subjectStems.size === 0 && src.tailStems.size === 0) {
      pushArr(emptyByDigits, src.digits, entry);
      continue;
    }
    const seen = new Set<string>();
    for (const s of [...src.subjectStems, ...src.tailStems]) {
      if (!seen.has(s)) {
        seen.add(s);
        pushArr(byDigitStem, `${src.digits}\0${s}`, entry);
      }
    }
  }
  return { emptyByDigits, byDigitStem };
}

function bucketForCandidate(
  cand: GroupedOccurrence,
  knownStems: ReadonlySet<string>,
  emptyByDigits: ReadonlyMap<string, ReadonlyArray<UniqueSrc>>,
  byDigitStem: ReadonlyMap<string, ReadonlyArray<UniqueSrc>>,
): ReadonlyArray<UniqueSrc> {
  let sawKnown = false;
  let smallest: ReadonlyArray<UniqueSrc> | undefined;
  for (const s of [...cand.subjectStems, ...cand.tailStems]) {
    if (!knownStems.has(s)) {
      continue;
    }
    sawKnown = true;
    const bucket = byDigitStem.get(`${cand.digits}\0${s}`);
    if (!bucket) {
      return [];
    }
    if (!smallest || bucket.length < smallest.length) {
      smallest = bucket;
    }
  }
  return sawKnown ? (smallest ?? []) : (emptyByDigits.get(cand.digits) ?? []);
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
  const { emptyByDigits, byDigitStem } = indexUniqueSources(sourceOccs);
  const matchCache = new Map<string, ReadonlyArray<UniqueSrc>>();
  const byClaim = new Map<number, Array<ReadonlyArray<UniqueSrc>>>();
  const seenByClaim = new Map<number, Set<string>>();
  for (const cand of candOccs) {
    const sig = occSig(cand);
    let matched = matchCache.get(sig);
    if (!matched) {
      matched = bucketForCandidate(cand, knownStems, emptyByDigits, byDigitStem).filter((u) =>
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
